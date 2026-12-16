import { describe, expect, test } from 'vitest'
import { proxyDecision } from '@/lib/auth/routes'

describe('proxyDecision', () => {
  test('a signed-out visitor is sent to /login for pages', () => {
    expect(proxyDecision('/campaigns', false)).toBe('redirect-login')
    expect(proxyDecision('/', false)).toBe('redirect-login')
    expect(proxyDecision('/settings', false)).toBe('redirect-login')
  })

  test('a signed-out visitor calling an API route gets 401, not a redirect', () => {
    expect(proxyDecision('/api/videos/abc/download', false)).toBe('unauthorized')
    expect(proxyDecision('/api/campaigns/abc/download', false)).toBe('unauthorized')
  })

  test('the login page is open to everyone', () => {
    expect(proxyDecision('/login', false)).toBe('allow')
  })

  test('a signed-in person on /login goes to the campaigns list', () => {
    expect(proxyDecision('/login', true)).toBe('redirect-home')
  })

  test('cron routes are open to the proxy because they check their own secret', () => {
    expect(proxyDecision('/api/cron/advance-jobs', false)).toBe('allow')
    expect(proxyDecision('/api/cron/cleanup-files', false)).toBe('allow')
  })

  test('a signed-in person can see pages and API routes', () => {
    expect(proxyDecision('/campaigns', true)).toBe('allow')
    expect(proxyDecision('/api/videos/abc/download', true)).toBe('allow')
  })

  test('a path that only looks like a public one is not public', () => {
    expect(proxyDecision('/login-fake', false)).toBe('redirect-login')
    expect(proxyDecision('/api/cronjobs', false)).toBe('unauthorized')
    expect(proxyDecision('/api/cron', false)).toBe('unauthorized')
  })
})
