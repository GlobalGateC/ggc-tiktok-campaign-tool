import { describe, expect, test } from 'vitest'
import { canChangeRole, canManageTeam, canRemoveMember, validateTemporaryPassword, type Member } from '@/lib/auth/team'

const admin = (id: string): Member => ({ userId: id, email: `${id}@x.com`, role: 'admin' })
const approver = (id: string): Member => ({ userId: id, email: `${id}@x.com`, role: 'approver' })

describe('canManageTeam', () => {
  test('only admins manage the team', () => {
    expect(canManageTeam({ role: 'admin' })).toBe(true)
    expect(canManageTeam({ role: 'approver' })).toBe(false)
  })
})

describe('canRemoveMember', () => {
  test('an admin can remove an approver', () => {
    expect(canRemoveMember([admin('a'), approver('b')], 'b', 'a')).toEqual({ ok: true })
  })
  test('nobody can remove themselves', () => {
    const r = canRemoveMember([admin('a'), admin('b')], 'a', 'a')
    expect(r.ok).toBe(false)
  })
  test('the last admin cannot be removed', () => {
    const r = canRemoveMember([admin('a'), approver('b')], 'a', 'b')
    expect(r.ok).toBe(false)
  })
  test('one of two admins can be removed by the other', () => {
    expect(canRemoveMember([admin('a'), admin('b')], 'b', 'a')).toEqual({ ok: true })
  })
  test('an unknown member cannot be removed', () => {
    expect(canRemoveMember([admin('a')], 'zzz', 'a').ok).toBe(false)
  })
})

describe('canChangeRole', () => {
  test('the last admin cannot be turned into an approver', () => {
    expect(canChangeRole([admin('a'), approver('b')], 'a', 'approver').ok).toBe(false)
  })
  test('with two admins one can become an approver', () => {
    expect(canChangeRole([admin('a'), admin('b')], 'b', 'approver')).toEqual({ ok: true })
  })
  test('an approver can become an admin', () => {
    expect(canChangeRole([admin('a'), approver('b')], 'b', 'admin')).toEqual({ ok: true })
  })
})

describe('validateTemporaryPassword', () => {
  test('needs at least 12 characters', () => {
    expect(validateTemporaryPassword('short')).toMatch(/12/)
    expect(validateTemporaryPassword('exactly-12-ch')).toBeNull()
  })
})
