import { describe, expect, test } from 'vitest'
import { ClipError, estimateClip, getClip, startClip } from '@/lib/ai/higgsfield'
import * as fx from './higgsfield.fixtures'

const CRED = 'fake-key-id:fake-key-secret'
type Call = { url: string; init: RequestInit }

function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
}

const params = {
  imageUrl: 'https://files.example.com/pic.jpg',
  prompt: 'slow push in',
  durationSec: 5,
  resolution: '720p' as const,
  idempotencyKey: 'idem-1',
}

const headersOf = (c: Call) => c.init.headers as Record<string, string>

describe('startClip', () => {
  test('posts the documented request with the credential and idempotency key', async () => {
    const calls: Call[] = []
    await startClip(params, { credential: CRED, fetchImpl: fakeFetch(200, fx.accepted, calls) })
    expect(calls[0].url).toBe('https://api.higgsfield.ai/bytedance/seedance-2.5/image-to-video')
    expect(calls[0].init.method).toBe('POST')
    expect(headersOf(calls[0]).Authorization).toBe(`Key ${CRED}`)
    expect(headersOf(calls[0])['Idempotency-Key']).toBe('idem-1')
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      image_url: params.imageUrl,
      prompt: 'slow push in',
      duration: 5,
      resolution: '720p',
      generate_audio: false,
    })
  })

  test('returns the request id', async () => {
    const r = await startClip(params, { credential: CRED, fetchImpl: fakeFetch(200, fx.accepted) })
    expect(r).toEqual({ requestId: 'req-123' })
  })

  test('generateAudio can be turned on', async () => {
    const calls: Call[] = []
    await startClip({ ...params, generateAudio: true }, { credential: CRED, fetchImpl: fakeFetch(200, fx.accepted, calls) })
    expect(JSON.parse(String(calls[0].init.body)).generate_audio).toBe(true)
  })

  test('a 401 throws ClipError without the credential text and is not retryable', async () => {
    const err = await startClip(params, { credential: CRED, fetchImpl: fakeFetch(401, fx.invalidCredentials) }).catch((e) => e)
    expect(err).toBeInstanceOf(ClipError)
    expect(err.httpStatus).toBe(401)
    expect(err.retryable).toBe(false)
    expect(err.message).toContain('Invalid credentials')
    expect(err.message).not.toContain('fake-key')
  })

  test('403 (no balance) is not retryable and says so; 503 and 429 are retryable', async () => {
    const e403 = await startClip(params, { credential: CRED, fetchImpl: fakeFetch(403, fx.insufficientBalance) }).catch((e) => e)
    expect(e403.retryable).toBe(false)
    expect(e403.message).toContain('Insufficient balance')
    const e503 = await startClip(params, { credential: CRED, fetchImpl: fakeFetch(503, { detail: 'not ready' }) }).catch((e) => e)
    const e429 = await startClip(params, { credential: CRED, fetchImpl: fakeFetch(429, { detail: 'queue full' }) }).catch((e) => e)
    expect(e503.retryable).toBe(true)
    expect(e429.retryable).toBe(true)
  })
})

describe('getClip', () => {
  const get = (body: unknown, calls: Call[] = []) =>
    getClip('req-123', { credential: CRED, fetchImpl: fakeFetch(200, body, calls) })

  test('reads the documented status url with the credential', async () => {
    const calls: Call[] = []
    await get(fx.queued, calls)
    expect(calls[0].url).toBe('https://api.higgsfield.ai/requests/req-123/status')
    expect(headersOf(calls[0]).Authorization).toBe(`Key ${CRED}`)
  })

  test('maps queued, in_progress and completed', async () => {
    expect(await get(fx.queued)).toEqual({ status: 'queued' })
    expect(await get(fx.inProgress)).toEqual({ status: 'running' })
    expect(await get(fx.completed)).toEqual({ status: 'done', videoUrl: 'https://cdn.example.com/out.mp4' })
  })

  test('failed carries a readable reason', async () => {
    expect(await get(fx.failed)).toEqual({ status: 'failed', error: 'Generation failed' })
  })

  test('moderated (nsfw) and canceled become failed with a plain reason', async () => {
    const moderated = await get(fx.nsfw)
    expect(moderated.status).toBe('failed')
    expect(moderated.error).toMatch(/moderat/i)
    const canceled = await get(fx.canceled)
    expect(canceled.status).toBe('failed')
    expect(canceled.error).toMatch(/cancel/i)
  })

  test('completed without a video url is a failure, not a success', async () => {
    const r = await get({ status: 'completed', request_id: 'req-123' })
    expect(r.status).toBe('failed')
  })

  test('a 404 throws ClipError and is not retryable', async () => {
    const err = await getClip('nope', { credential: CRED, fetchImpl: fakeFetch(404, { detail: 'Not found' }) }).catch((e) => e)
    expect(err).toBeInstanceOf(ClipError)
    expect(err.retryable).toBe(false)
  })
})

describe('estimateClip', () => {
  test('posts to the estimate endpoint and returns dollars as a number', async () => {
    const calls: Call[] = []
    const usd = await estimateClip(params, { credential: CRED, fetchImpl: fakeFetch(200, fx.estimate, calls) })
    expect(calls[0].url).toBe('https://api.higgsfield.ai/estimate/bytedance/seedance-2.5/image-to-video')
    expect(usd).toBe(0.094)
  })

  test('reads the real pricing description: rate for the resolution times the seconds', async () => {
    const at = (resolution: '480p' | '720p' | '1080p', durationSec: number) =>
      estimateClip({ ...params, resolution, durationSec }, { credential: CRED, fetchImpl: fakeFetch(200, fx.estimateDescription) })
    expect(await at('720p', 5)).toBeCloseTo(1.3235, 4)
    expect(await at('480p', 10)).toBeCloseTo(1.177, 4)
    expect(await at('1080p', 5)).toBeCloseTo(3.259, 3)
  })

  test('an answer it cannot read as a price throws ClipError instead of returning NaN', async () => {
    const err = await estimateClip(params, { credential: CRED, fetchImpl: fakeFetch(200, { something: 'else' }) }).catch((e) => e)
    expect(err).toBeInstanceOf(ClipError)
    expect(err.retryable).toBe(false)
  })
})
