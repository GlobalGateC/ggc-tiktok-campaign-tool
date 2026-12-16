'use server'

import { revalidatePath } from 'next/cache'
import { requireUser, sessionClient } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { canChangeRole, canManageTeam, canRemoveMember, validateTemporaryPassword, type Member } from '@/lib/auth/team'
import { loadMembers } from '@/lib/auth/members'

export type FormState = { error?: string; ok?: string } | undefined

async function requireAdmin() {
  const user = await requireUser()
  if (!canManageTeam(user)) throw new Error('Only administrators can do this')
  return user
}


export async function saveBrandGuide(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin()
  const text = String(form.get('brandGuide') ?? '').trim()
  if (text.length > 8000) return { error: 'The brand guide is too long. Keep it under 8,000 characters.' }
  const { error } = await adminClient().from('settings').upsert({ key: 'brand_guide', value: text })
  if (error) return { error: 'Could not save. Try again.' }
  revalidatePath('/settings')
  return { ok: 'Brand guide saved. New videos will follow it.' }
}

export async function addMember(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin()
  const email = String(form.get('email') ?? '').trim().toLowerCase()
  const role = String(form.get('role') ?? '')
  const password = String(form.get('password') ?? '')
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'Enter a valid email address.' }
  if (role !== 'admin' && role !== 'approver') return { error: 'Pick a role.' }
  const weak = validateTemporaryPassword(password)
  if (weak) return { error: weak }

  const db = adminClient()
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) {
    return { error: /already/i.test(error?.message ?? '') ? 'That email already has a sign-in.' : 'Could not add this person. Try again.' }
  }
  const { error: roleError } = await db.from('team_members').insert({ user_id: data.user.id, role })
  if (roleError) {
    await db.auth.admin.deleteUser(data.user.id)
    return { error: 'Could not add this person. Try again.' }
  }
  revalidatePath('/settings')
  return { ok: `${email} was added. Send them the temporary password yourself and ask them to change it after signing in.` }
}

export async function removeMember(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin()
  const targetId = String(form.get('userId') ?? '')
  const check = canRemoveMember(await loadMembers(), targetId, actor.id)
  if (!check.ok) return { error: check.reason }
  const { error } = await adminClient().auth.admin.deleteUser(targetId)
  if (error) return { error: 'Could not remove this person. Try again.' }
  revalidatePath('/settings')
  return { ok: 'Removed.' }
}

export async function changeRole(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin()
  const targetId = String(form.get('userId') ?? '')
  const role = String(form.get('role') ?? '')
  if (role !== 'admin' && role !== 'approver') return { error: 'Pick a role.' }
  const check = canChangeRole(await loadMembers(), targetId, role)
  if (!check.ok) return { error: check.reason }
  const { error } = await adminClient().from('team_members').update({ role }).eq('user_id', targetId)
  if (error) return { error: 'Could not change the role. Try again.' }
  revalidatePath('/settings')
  return { ok: 'Role changed.' }
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  await requireUser()
  const password = String(form.get('password') ?? '')
  const weak = validateTemporaryPassword(password)
  if (weak) return { error: weak }
  const { error } = await (await sessionClient()).auth.updateUser({ password })
  if (error) return { error: 'Could not change the password. Sign in again and retry.' }
  return { ok: 'Password changed.' }
}
