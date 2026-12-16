'use client'

import { useActionState } from 'react'
import { addMember, changePassword, changeRole, removeMember, saveBrandGuide, type FormState } from './actions'
import { areaField, errorText, labelText, okText, primaryButton, quietButton, textField } from '@/app/ui'

function Message({ state }: { state: FormState }) {
  if (state?.error) return <p role="alert" className={errorText}>{state.error}</p>
  if (state?.ok) return <p role="status" className={okText}>{state.ok}</p>
  return null
}

export function BrandGuideForm({ initial, canEdit }: { initial: string; canEdit: boolean }) {
  const [state, action, pending] = useActionState(saveBrandGuide, undefined)
  return (
    <form action={action} className="space-y-4">
      <label htmlFor="brandGuide" className={labelText}>Brand guide</label>
      <textarea
        id="brandGuide"
        name="brandGuide"
        rows={8}
        defaultValue={initial}
        readOnly={!canEdit}
        placeholder="Tone of voice, words to use or avoid, things the videos must never say."
        className={areaField}
      />
      <Message state={state} />
      {canEdit ? (
        <button disabled={pending} className={primaryButton}>{pending ? 'Saving…' : 'Save brand guide'}</button>
      ) : (
        <p className="text-sm text-steel">Only administrators can edit the brand guide.</p>
      )}
    </form>
  )
}

export function AddMemberForm() {
  const [state, action, pending] = useActionState(addMember, undefined)
  return (
    <form action={action} className="grid gap-6 sm:grid-cols-2" noValidate>
      <div>
        <label htmlFor="member-email" className={labelText}>Email</label>
        <input id="member-email" name="email" type="email" autoComplete="off" required className={textField} />
      </div>
      <div>
        <label htmlFor="member-password" className={labelText}>Temporary password (12 characters or more)</label>
        <input id="member-password" name="password" type="text" autoComplete="off" required className={textField} />
      </div>
      <div>
        <label htmlFor="member-role" className={labelText}>Role</label>
        <select id="member-role" name="role" defaultValue="approver" className={textField}>
          <option value="approver">Approver: reviews and downloads videos</option>
          <option value="admin">Administrator: also manages the team and brand guide</option>
        </select>
      </div>
      <div className="flex items-end"><button disabled={pending} className={primaryButton}>{pending ? 'Adding…' : 'Add person'}</button></div>
      <div className="sm:col-span-2"><Message state={state} /></div>
    </form>
  )
}

export function MemberRow({ userId, email, role, isSelf }: { userId: string; email: string; role: string; isSelf: boolean }) {
  const [roleState, roleAction, rolePending] = useActionState(changeRole, undefined)
  const [removeState, removeAction, removePending] = useActionState(removeMember, undefined)
  const other = role === 'admin' ? 'approver' : 'admin'
  return (
    <tr className="border-b border-rule align-top">
      <td className="py-4 pr-4">
        <p className="font-medium">{email}{isSelf && <span className="text-steel"> (you)</span>}</p>
        <Message state={roleState ?? removeState} />
      </td>
      <td className="py-4 pr-4">{role === 'admin' ? 'Administrator' : 'Approver'}</td>
      <td className="py-4">
        {!isSelf && (
          <div className="flex flex-wrap gap-2">
            <form action={roleAction}>
              <input type="hidden" name="userId" value={userId} />
              <input type="hidden" name="role" value={other} />
              <button disabled={rolePending} className={quietButton}>Make {other === 'admin' ? 'administrator' : 'approver'}</button>
            </form>
            <form action={removeAction}>
              <input type="hidden" name="userId" value={userId} />
              <button disabled={removePending} className={`${quietButton} text-reject`}>Remove</button>
            </form>
          </div>
        )}
      </td>
    </tr>
  )
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined)
  return (
    <form action={action} className="max-w-md space-y-4" noValidate>
      <div>
        <label htmlFor="new-password" className={labelText}>New password (12 characters or more)</label>
        <input id="new-password" name="password" type="password" autoComplete="new-password" required className={textField} />
      </div>
      <Message state={state} />
      <button disabled={pending} className={primaryButton}>{pending ? 'Saving…' : 'Change password'}</button>
    </form>
  )
}
