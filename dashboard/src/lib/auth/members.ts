import { adminClient } from '../supabase/admin'
import type { Role } from '../videos/access'
import type { Member } from './team'

/** Team members with their sign-in email. Server-only: never expose through a server action. */
export async function loadMembers(): Promise<Member[]> {
  const db = adminClient()
  const [{ data: rows }, { data: list }] = await Promise.all([
    db.from('team_members').select('user_id, role'),
    db.auth.admin.listUsers({ perPage: 1000 }),
  ])
  const emails = new Map((list?.users ?? []).map((u) => [u.id, u.email ?? '']))
  return (rows ?? []).map((r) => ({ userId: r.user_id as string, email: emails.get(r.user_id as string) ?? '', role: r.role as Role }))
}
