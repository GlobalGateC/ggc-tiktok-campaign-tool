import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { getServerEnv } from '../env'
import { requireTeamUser, Unauthorized, type TeamUser } from '../auth/guard'
import type { Role } from '../videos/access'
import { adminClient } from './admin'

/** The signed-in person's session, read from cookies (publishable key). */
export async function sessionClient() {
  const env = getServerEnv()
  const store = await cookies()
  return createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try {
          for (const { name, value, options } of items) store.set(name, value, options)
        } catch {
          // Called from a Server Component, where cookies are read-only. The proxy refreshes the session instead.
        }
      },
    },
  })
}

/** Throws Unauthorized unless a team member is signed in. */
export async function requireUser(): Promise<TeamUser> {
  return requireTeamUser({
    getUser: async () => {
      const { data } = await (await sessionClient()).auth.getUser()
      return data.user ? { id: data.user.id, email: data.user.email ?? null } : null
    },
    getRole: async (userId) => {
      const { data } = await adminClient().from('team_members').select('role').eq('user_id', userId).maybeSingle()
      return (data?.role as Role | undefined) ?? null
    },
  })
}

/** Same, but returns null instead of throwing. */
export async function getTeamUser(): Promise<TeamUser | null> {
  try {
    return await requireUser()
  } catch (e) {
    if (e instanceof Unauthorized) return null
    throw e
  }
}
