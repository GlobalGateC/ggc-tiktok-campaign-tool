import { createClient } from '@supabase/supabase-js'
import { getServerEnv } from '../env'

/** Server only. Uses the secret key, which bypasses row-level security. Never import this in browser code. */
export function adminClient() {
  const env = getServerEnv()
  return createClient(env.supabaseUrl, env.supabaseSecretKey, { auth: { persistSession: false, autoRefreshToken: false } })
}
