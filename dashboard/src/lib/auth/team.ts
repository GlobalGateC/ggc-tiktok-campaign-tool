import type { Role } from '../videos/access'

export type Member = { userId: string; email: string; role: Role }
export type Check = { ok: true } | { ok: false; reason: string }

export const MIN_PASSWORD_LENGTH = 12

export const canManageTeam = (user: { role: Role }) => user.role === 'admin'

const adminCount = (members: Member[]) => members.filter((m) => m.role === 'admin').length

/** Nobody removes themselves, and the team can never be left without an administrator. */
export function canRemoveMember(members: Member[], targetId: string, actorId: string): Check {
  const target = members.find((m) => m.userId === targetId)
  if (!target) return { ok: false, reason: 'That person is not on the team.' }
  if (targetId === actorId) return { ok: false, reason: 'You cannot remove yourself.' }
  if (target.role === 'admin' && adminCount(members) <= 1) return { ok: false, reason: 'The team needs at least one administrator.' }
  return { ok: true }
}

export function canChangeRole(members: Member[], targetId: string, newRole: Role): Check {
  const target = members.find((m) => m.userId === targetId)
  if (!target) return { ok: false, reason: 'That person is not on the team.' }
  if (target.role === 'admin' && newRole !== 'admin' && adminCount(members) <= 1) {
    return { ok: false, reason: 'The team needs at least one administrator.' }
  }
  return { ok: true }
}

export function validateTemporaryPassword(password: string): string | null {
  return password.length >= MIN_PASSWORD_LENGTH ? null : `Use at least ${MIN_PASSWORD_LENGTH} characters.`
}
