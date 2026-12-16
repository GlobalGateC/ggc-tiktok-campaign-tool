import { describe, expect, test } from 'vitest'
import { generateImage, ImageError } from '@/lib/ai/nanoBanana'

const KEY = 'AIza-fake-key-for-tests'
const PNG_BASE64 = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')

type Call = { url: string; init: RequestInit }

function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
}

const okBody = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG_BASE64 } }] } }] }

describe('generateImage', () => {
  test('calls the gemini-nano-banana-3 model with the key in a header, never in the URL', async () => {
    const calls: Call[] = []
    await generateImage('a warehouse', { apiKey: KEY, fetchImpl: fakeFetch(200, okBody, calls) })
    expect(calls[0].url).toContain('gemini-nano-banana-3:generateContent')
    expect(calls[0].url).not.toContain(KEY)
    expect((calls[0].init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY)
  })

  test('asks for image output and sends the prompt', async () => {
    const calls: Call[] = []
    await generateImage('a warehouse', { apiKey: KEY, fetchImpl: fakeFetch(200, okBody, calls) })
    const body = JSON.parse(String(calls[0].init.body))
    expect(body.generationConfig.responseModalities).toContain('IMAGE')
    expect(body.contents[0].parts[0].text).toBe('a warehouse')
  })

  test('returns the decoded image bytes and mime type', async () => {
    const image = await generateImage('x', { apiKey: KEY, fetchImpl: fakeFetch(200, okBody) })
    expect(image.mimeType).toBe('image/png')
    expect(Array.from(image.bytes)).toEqual([0x89, 0x50, 0x4e, 0x47])
  })

  test('includes a reference image in the request', async () => {
    const calls: Call[] = []
    const reference = { bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/jpeg' }
    await generateImage('x', { apiKey: KEY, reference, fetchImpl: fakeFetch(200, okBody, calls) })
    const parts = JSON.parse(String(calls[0].init.body)).contents[0].parts
    expect(parts[1].inlineData).toEqual({ mimeType: 'image/jpeg', data: Buffer.from([1, 2, 3]).toString('base64') })
  })

  test('a 429 throws ImageError with the status and Google status, and no key text', async () => {
    const body = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } }
    const err = await generateImage('x', { apiKey: KEY, fetchImpl: fakeFetch(429, body) }).catch((e) => e)
    expect(err).toBeInstanceOf(ImageError)
    expect(err.httpStatus).toBe(429)
    expect(err.googleStatus).toBe('RESOURCE_EXHAUSTED')
    expect(err.message).not.toContain(KEY)
  })

  test('a safety block throws ImageError with the reason', async () => {
    const body = { promptFeedback: { blockReason: 'SAFETY' } }
    const err = await generateImage('x', { apiKey: KEY, fetchImpl: fakeFetch(200, body) }).catch((e) => e)
    expect(err).toBeInstanceOf(ImageError)
    expect(err.message).toContain('SAFETY')
  })

  test('an answer with no image throws ImageError', async () => {
    const body = { candidates: [{ content: { parts: [{ text: 'sorry' }] } }] }
    await expect(generateImage('x', { apiKey: KEY, fetchImpl: fakeFetch(200, body) })).rejects.toBeInstanceOf(ImageError)
  })
})
