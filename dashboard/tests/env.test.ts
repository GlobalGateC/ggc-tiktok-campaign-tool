import { describe, expect, test } from 'vitest'
import { getServerEnv } from '@/lib/env'

const full = {
  GOOGLE_AI_API_KEY: 'secret-google-123',
  HIGGSFIELD_API_KEY: 'secret-higgs-id:secret-higgs-key',
  ANTHROPIC_API_KEY: 'secret-anthropic-456',
  SUPABASE_URL: 'https://abc.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_xyz',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_xyz',
}

describe('getServerEnv', () => {
  test('maps every variable to its field', () => {
    const env = getServerEnv(full)
    expect(env.googleKey).toBe(full.GOOGLE_AI_API_KEY)
    expect(env.higgsfieldKey).toBe(full.HIGGSFIELD_API_KEY)
    expect(env.anthropicKey).toBe(full.ANTHROPIC_API_KEY)
    expect(env.supabaseUrl).toBe(full.SUPABASE_URL)
    expect(env.supabasePublishableKey).toBe(full.SUPABASE_ANON_KEY)
    expect(env.supabaseSecretKey).toBe(full.SUPABASE_SERVICE_ROLE_KEY)
  })

  test('a missing variable throws and names it without leaking any value', () => {
    const { ANTHROPIC_API_KEY: _omit, ...rest } = full
    let message = ''
    try {
      getServerEnv(rest)
    } catch (e) {
      message = (e as Error).message
    }
    expect(message).toContain('ANTHROPIC_API_KEY')
    for (const value of Object.values(rest)) expect(message).not.toContain(value)
  })

  test('an empty HIGGSFIELD_API_SECRET is accepted', () => {
    expect(() => getServerEnv({ ...full, HIGGSFIELD_API_SECRET: '' })).not.toThrow()
  })

  test('an empty value counts as missing for required variables', () => {
    expect(() => getServerEnv({ ...full, GOOGLE_AI_API_KEY: '' })).toThrow(/GOOGLE_AI_API_KEY/)
  })

  test('AI_MODE defaults to live and accepts stub', () => {
    expect(getServerEnv(full).aiMode).toBe('live')
    expect(getServerEnv({ ...full, AI_MODE: 'stub' }).aiMode).toBe('stub')
  })

  test('an unknown AI_MODE throws', () => {
    expect(() => getServerEnv({ ...full, AI_MODE: 'maybe' })).toThrow(/AI_MODE/)
  })

  test('claudeModel defaults to claude-sonnet-5-5 and can be overridden', () => {
    expect(getServerEnv(full).claudeModel).toBe('claude-sonnet-5-5')
    expect(getServerEnv({ ...full, CLAUDE_MODEL: 'claude-opus-5-5' }).claudeModel).toBe('claude-opus-5-5')
  })
})
