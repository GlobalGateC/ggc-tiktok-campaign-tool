import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { canManageTeam } from '@/lib/auth/team'
import { loadMembers } from '@/lib/auth/members'
import { AddMemberForm, BrandGuideForm, MemberRow, PasswordForm } from './Forms'

export default async function SettingsPage() {
  const user = await requireUser()
  const isAdmin = canManageTeam(user)
  const { data } = await adminClient().from('settings').select('value').eq('key', 'brand_guide').maybeSingle()
  const brandGuide = typeof data?.value === 'string' ? data.value : ''
  const members = isAdmin ? await loadMembers() : []

  return (
    <div className="max-w-4xl space-y-16">
      <h1 className="font-display text-4xl font-bold">Settings</h1>

      <section aria-labelledby="brand" className="border-t-2 border-ink pt-6">
        <h2 id="brand" className="font-display text-2xl font-bold">Brand guide</h2>
        <p className="mb-6 mt-2 max-w-prose text-steel">Every script the AI writes follows this. Describe how Global Gate Consulting sounds and what the videos must never say.</p>
        <BrandGuideForm initial={brandGuide} canEdit={isAdmin} />
      </section>

      {isAdmin && (
        <section aria-labelledby="team" className="border-t-2 border-ink pt-6">
          <h2 id="team" className="font-display text-2xl font-bold">Team</h2>
          <p className="mb-6 mt-2 max-w-prose text-steel">Only the people listed here can sign in and see campaigns.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left">
              <thead>
                <tr className="border-b border-rule text-sm text-steel">
                  <th scope="col" className="py-3 pr-4 font-medium">Person</th>
                  <th scope="col" className="py-3 pr-4 font-medium">Role</th>
                  <th scope="col" className="py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <MemberRow key={m.userId} {...m} isSelf={m.userId === user.id} />
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="mb-4 mt-10 font-display text-xl font-bold">Add a person</h3>
          <AddMemberForm />
        </section>
      )}

      <section aria-labelledby="password" className="border-t-2 border-ink pt-6">
        <h2 id="password" className="mb-6 font-display text-2xl font-bold">Your password</h2>
        <PasswordForm />
      </section>
    </div>
  )
}
