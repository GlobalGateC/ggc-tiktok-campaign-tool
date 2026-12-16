import { describe, expect, test } from 'vitest'
import { requireTeamUser, Unauthorized, type AuthDeps } from '@/lib/auth/guard'

const deps = (user: { id: string; email: string | null } | null, role: string | null, spy: { roleCalls: number } = { roleCalls: 0 }): AuthDeps => ({
  getUser: async () => user,
  getRole: async () => (spy.roleCalls++, role as never),
})

describe('requireTeamUser', () => {
  test('no session throws Unauthorized and does not even look up a role', async () => {
    const spy = { roleCalls: 0 }
    await expect(requireTeamUser(deps(null, 'admin', spy))).rejects.toBeInstanceOf(Unauthorized)
    expect(spy.roleCalls).toBe(0)
  })

  test('a signed-in person who is not on the team throws Unauthorized', async () => {
    await expect(requireTeamUser(deps({ id: 'u1', email: 'a@b.com' }, null))).rejects.toBeInstanceOf(Unauthorized)
  })

  test('an unknown role throws Unauthorized', async () => {
    await expect(requireTeamUser(deps({ id: 'u1', email: 'a@b.com' }, 'visitor'))).rejects.toBeInstanceOf(Unauthorized)
  })

  test('a team member gets their id, email and role', async () => {
    await expect(requireTeamUser(deps({ id: 'u1', email: 'a@b.com' }, 'approver'))).resolves.toEqual({ id: 'u1', email: 'a@b.com', role: 'approver' })
    await expect(requireTeamUser(deps({ id: 'u2', email: null }, 'admin'))).resolves.toEqual({ id: 'u2', email: '', role: 'admin' })
  })
})
