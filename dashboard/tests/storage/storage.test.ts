import { describe, expect, test } from 'vitest'
import { signedUrl, StorageError, uploadFile } from '@/lib/storage/storage'

const KEY = 'sb_secret_fake_for_tests'
const BASE = 'https://abc.supabase.co'
type Call = { url: string; init: RequestInit }

function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
}
const opts = (f: typeof fetch) => ({ baseUrl: BASE, secretKey: KEY, fetchImpl: f })

describe('uploadFile', () => {
  test('posts the bytes to the bucket path with the key in a header only', async () => {
    const calls: Call[] = []
    await uploadFile('videos', 'a/b.jpg', new Uint8Array([1, 2]), 'image/jpeg', opts(fakeFetch(200, { Key: 'videos/a/b.jpg' }, calls)))
    expect(calls[0].url).toBe(`${BASE}/storage/v1/object/videos/a/b.jpg`)
    expect(calls[0].url).not.toContain(KEY)
    const h = calls[0].init.headers as Record<string, string>
    expect(h.apikey).toBe(KEY)
    expect(h['content-type']).toBe('image/jpeg')
    expect(h['x-upsert']).toBe('true')
  })

  test('an error throws StorageError with the status and no key text', async () => {
    const err = await uploadFile('videos', 'a.jpg', new Uint8Array([1]), 'image/jpeg', opts(fakeFetch(400, { message: 'Bucket not found' }))).catch((e) => e)
    expect(err).toBeInstanceOf(StorageError)
    expect(err.httpStatus).toBe(400)
    expect(err.message).toContain('Bucket not found')
    expect(err.message).not.toContain(KEY)
  })
})

describe('signedUrl', () => {
  test('returns an absolute link built from the signed path', async () => {
    const calls: Call[] = []
    const url = await signedUrl('videos', 'a/b.jpg', 3600, opts(fakeFetch(200, { signedURL: '/object/sign/videos/a/b.jpg?token=tok' }, calls)))
    expect(url).toBe(`${BASE}/storage/v1/object/sign/videos/a/b.jpg?token=tok`)
    expect(calls[0].url).toBe(`${BASE}/storage/v1/object/sign/videos/a/b.jpg`)
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ expiresIn: 3600 })
  })

  test('an error throws StorageError', async () => {
    await expect(signedUrl('videos', 'x', 60, opts(fakeFetch(404, { message: 'Object not found' })))).rejects.toBeInstanceOf(StorageError)
  })
})

describe('deleteFiles', () => {
  test('sends the paths in one delete request, in batches, with the key in a header only', async () => {
    const { deleteFiles } = await import('@/lib/storage/storage')
    const calls: Call[] = []
    const paths = Array.from({ length: 250 }, (_, i) => `a/${i}.mp4`)
    await deleteFiles('videos', paths, opts(fakeFetch(200, [], calls)))
    expect(calls).toHaveLength(3)
    expect(calls[0].init.method).toBe('DELETE')
    expect(calls[0].url).toBe(`${BASE}/storage/v1/object/videos`)
    expect(calls[0].url).not.toContain(KEY)
    expect(JSON.parse(String(calls[0].init.body)).prefixes).toHaveLength(100)
  })

  test('nothing to delete means no request', async () => {
    const { deleteFiles } = await import('@/lib/storage/storage')
    const calls: Call[] = []
    await deleteFiles('videos', [], opts(fakeFetch(200, [], calls)))
    expect(calls).toHaveLength(0)
  })

  test('an error throws StorageError', async () => {
    const { deleteFiles } = await import('@/lib/storage/storage')
    await expect(deleteFiles('videos', ['a'], opts(fakeFetch(500, { message: 'boom' })))).rejects.toBeInstanceOf(StorageError)
  })
})
