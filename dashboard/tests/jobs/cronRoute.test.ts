import { afterEach, describe, expect, test } from 'vitest'
import { GET } from '@/app/api/cron/advance-jobs/route'

const call = (headers?: Record<string, string>) => GET(new Request('http://localhost/api/cron/advance-jobs', { headers }))
const original = process.env.CRON_SECRET
afterEach(() => {
  if (original === undefined) delete process.env.CRON_SECRET
  else process.env.CRON_SECRET = original
})

describe('GET /api/cron/advance-jobs', () => {
  test('401 without the secret', async () => {
    process.env.CRON_SECRET = 'a-long-secret-value'
    expect((await call()).status).toBe(401)
  })
  test('401 with a wrong secret', async () => {
    process.env.CRON_SECRET = 'a-long-secret-value'
    expect((await call({ authorization: 'Bearer nope' })).status).toBe(401)
  })
  test('401 when no secret is configured at all, even if the header is empty-ish', async () => {
    delete process.env.CRON_SECRET
    expect((await call({ authorization: 'Bearer ' })).status).toBe(401)
    expect((await call({ authorization: 'Bearer undefined' })).status).toBe(401)
  })
})

describe('GET /api/cron/cleanup-files', () => {
  test('401 without the secret, with a wrong one, or with no secret configured', async () => {
    const { GET: cleanup } = await import('@/app/api/cron/cleanup-files/route')
    const get = (headers?: Record<string, string>) => cleanup(new Request('http://localhost/api/cron/cleanup-files', { headers }))
    process.env.CRON_SECRET = 'a-long-secret-value'
    expect((await get()).status).toBe(401)
    expect((await get({ authorization: 'Bearer nope' })).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await get({ authorization: 'Bearer ' })).status).toBe(401)
  })
})
