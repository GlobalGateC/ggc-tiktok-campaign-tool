import type { Role } from '../videos/access'

export class Unauthorized extends Error {
  constructor() {
    super('Not signed in as a team member')
    this.name = 'Unauthorized'
  }
}

export type TeamUser = { id: string; email: string; role: Role }

export type AuthDeps = {
  getUser: () => Promise<{ id: string; email: string | null } | null>
  getRole: (userId: string) => Promise<Role | null>
}

const ROLES: readonly string[] = ['admin', 'approver']

/**
 * Every page and API route that shows or changes data calls this first.
 * Signed out, or signed in but not on the team: Unauthorized. Never data.
 */
export async function requireTeamUser(deps: AuthDeps): Promise<TeamUser> {
  const user = await deps.getUser()
  if (!user) throw new Unauthorized()
  const role = await deps.getRole(user.id)
  if (!role || !ROLES.includes(role)) throw new Unauthorized()
  return { id: user.id, email: user.email ?? '', role }
}
