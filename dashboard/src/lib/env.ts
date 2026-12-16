export type ServerEnv = {
  googleKey: string
  higgsfieldKey: string
  anthropicKey: string
  supabaseUrl: string
  supabasePublishableKey: string
  supabaseSecretKey: string
  claudeModel: string
  aiMode: 'live' | 'stub'
}

type Source = Record<string, string | undefined>

const REQUIRED = [
  'GOOGLE_AI_API_KEY',
  'HIGGSFIELD_API_KEY',
  'ANTHROPIC_API_KEY',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const

/**
 * Reads and checks the server settings. Errors name the missing variables only,
 * never a value. HIGGSFIELD_API_SECRET is not used: the Higgsfield credential is
 * one string, KEY_ID:KEY_SECRET.
 */
export function getServerEnv(source: Source = process.env): ServerEnv {
  const missing = REQUIRED.filter((name) => !source[name])
  if (missing.length > 0) {
    throw new Error(`Missing settings: ${missing.join(', ')}`)
  }

  const aiMode = source.AI_MODE || 'live'
  if (aiMode !== 'live' && aiMode !== 'stub') {
    throw new Error('Invalid AI_MODE: use "live" or "stub"')
  }

  return {
    googleKey: source.GOOGLE_AI_API_KEY!,
    higgsfieldKey: source.HIGGSFIELD_API_KEY!,
    anthropicKey: source.ANTHROPIC_API_KEY!,
    supabaseUrl: source.SUPABASE_URL!,
    supabasePublishableKey: source.SUPABASE_ANON_KEY!,
    supabaseSecretKey: source.SUPABASE_SERVICE_ROLE_KEY!,
    claudeModel: source.CLAUDE_MODEL || 'claude-sonnet-5-5',
    aiMode,
  }
}
