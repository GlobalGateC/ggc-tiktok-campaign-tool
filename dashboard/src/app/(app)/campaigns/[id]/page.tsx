import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { regionInputsFor } from '@/lib/campaign/regions'
import { suggestSplit } from '@/lib/campaign/budgetSplit'
import { CampaignTabs } from './CampaignTabs'
import { BudgetSplitForm } from './BudgetSplitForm'
import { EndCampaign } from './EndCampaign'
import { DeleteCampaign } from './DeleteCampaign'
import { deleteSummary } from '@/lib/jobs/liveDelete'
import { canManageTeam } from '@/lib/auth/team'
import { deleteDate, filesDue } from '@/lib/jobs/retention'

const OBJECTIVE: Record<string, string> = { awareness: 'Awareness', traffic: 'Traffic', leads: 'Leads', consultations: 'Consultations' }
const LANGUAGE: Record<string, string> = { en: 'English', es: 'Spanish' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const { data: c } = await adminClient().from('campaigns').select('*').eq('id', id).maybeSingle()
  if (!c) notFound()

  const countries = c.countries as string[]
  const suggestion = suggestSplit(Number(c.budget_usd), regionInputsFor(countries))
  const saved = c.budget_split as { region: string; amountUsd: number; reason: string }[] | null
  const split = saved ?? suggestion.allocations

  const { data: setting } = await adminClient().from('settings').select('value').eq('key', 'retention_days').maybeSingle()
  const retentionDays = Number(setting?.value ?? 30)
  const endedAt = c.ended_at as string | null
  const due = filesDue([{ id, endedAt }], new Date(), retentionDays)
  const shortDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

  const summary = canManageTeam(user) ? await deleteSummary(id) : null

  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-4xl font-bold">{c.name}</h1>
      <p className="mt-2 text-steel">{c.type}</p>
      <CampaignTabs id={id} active="" />

      <dl className="mt-10 grid gap-x-10 gap-y-6 sm:grid-cols-2">
        <div><dt className="text-sm font-medium text-steel">Goal</dt><dd>{OBJECTIVE[c.objective] ?? c.objective}</dd></div>
        <div><dt className="text-sm font-medium text-steel">Budget</dt><dd className="tabular-nums">${Number(c.budget_usd).toLocaleString('en-US')}</dd></div>
        <div><dt className="text-sm font-medium text-steel">Countries</dt><dd>{countries.join(', ')}</dd></div>
        <div><dt className="text-sm font-medium text-steel">Languages</dt><dd>{(c.languages as string[]).map((l) => LANGUAGE[l] ?? l).join(', ')}</dd></div>
        <div className="sm:col-span-2"><dt className="text-sm font-medium text-steel">Audience</dt><dd className="max-w-prose">{c.audience}</dd></div>
      </dl>

      <section aria-labelledby="split" className="mt-14 border-t-2 border-ink pt-6">
        <h2 id="split" className="font-display text-2xl font-bold">How to split the budget</h2>
        <p className="mb-6 mt-2 max-w-prose text-steel">
          A suggestion based on starting estimates, not measured results. Change any amount; the total must stay the same.
        </p>
        {suggestion.warning && <p className="mb-6 border-l-4 border-hold pl-3 text-hold">{suggestion.warning}</p>}
        <BudgetSplitForm campaignId={id} budget={Number(c.budget_usd)} rows={split} />
      </section>

      <section aria-labelledby="ending" className="mt-14 border-t-2 border-ink pt-6">
        <h2 id="ending" className="font-display text-2xl font-bold">Ending the campaign</h2>
        {endedAt && due.deleteIds.length > 0 ? (
          <p className="mt-2 max-w-prose text-steel">
            This campaign ended on {shortDate(new Date(endedAt))}. Its video files are removed from {shortDate(deleteDate(endedAt, retentionDays))}. Scripts, captions and decisions are kept.
          </p>
        ) : endedAt ? (
          <p className={`mt-2 max-w-prose ${due.warnIds.length > 0 ? 'border-l-4 border-hold pl-3 text-hold' : 'text-steel'}`}>
            This campaign ended on {shortDate(new Date(endedAt))}. Its video files will be deleted on {shortDate(deleteDate(endedAt, retentionDays))}. Download the approved videos from the Review tab before then.
          </p>
        ) : (
          <p className="mt-2 max-w-prose text-steel">
            When the campaign is over, end it. Its video files are then deleted after {retentionDays} days. Scripts, captions and decisions are kept.
          </p>
        )}
        {canManageTeam(user) && <EndCampaign campaignId={id} ended={Boolean(endedAt)} retentionDays={retentionDays} />}
      </section>

      {summary && (
        <section aria-labelledby="deleting" className="mt-14 border-t-2 border-ink pt-6">
          <h2 id="deleting" className="font-display text-2xl font-bold">Deleting the campaign</h2>
          <p className="mb-4 mt-2 max-w-prose text-steel">Removes the campaign, its topics, scripts, videos and stored files right away. Use End campaign instead if you only want the files cleared after {retentionDays} days.</p>
          <DeleteCampaign campaignId={id} name={c.name} {...summary} />
        </section>
      )}
    </div>
  )
}
