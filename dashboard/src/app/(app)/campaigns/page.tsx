import Link from 'next/link'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'

const STATUS: Record<string, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'text-steel' },
  live: { label: 'Live', className: 'text-stamp font-semibold' },
  finished: { label: 'Finished', className: 'text-steel' },
}

const LANGUAGE: Record<string, string> = { en: 'English', es: 'Spanish' }

const primaryButton = 'inline-block rounded-[3px] bg-ink px-5 py-3 font-medium text-sheet transition-colors hover:bg-[#1d3556]'

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  await requireUser()
  const { deleted } = await searchParams
  const { data: campaigns, error } = await adminClient().from('campaigns').select('*').order('created_at', { ascending: false })
  if (error) throw new Error('Could not load the campaigns')

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl font-bold">Campaigns</h1>
        {campaigns.length > 0 && (
          <Link href="/campaigns/new" className={primaryButton}>
            New campaign
          </Link>
        )}
      </div>

      {deleted === '1' && <p role="status" className="mt-6 max-w-prose border-l-4 border-stamp pl-3 text-stamp">Campaign deleted.</p>}

      {campaigns.length === 0 ? (
        <div className="mt-12 max-w-xl border-t-2 border-ink pt-8">
          <p className="font-display text-2xl font-bold">No campaigns yet</p>
          <p className="mb-8 mt-2 text-steel">
            A campaign holds the countries, budget and goal. Create one and the tool suggests topics, then makes the videos for your team to review.
          </p>
          <Link href="/campaigns/new" className={primaryButton}>
            Create your first campaign
          </Link>
        </div>
      ) : (
        <div className="mt-10 overflow-x-auto">
          <table className="w-full min-w-[40rem] border-t-2 border-ink text-left">
            <thead>
              <tr className="border-b border-rule text-sm text-steel">
                <th scope="col" className="py-3 pr-4 font-medium">Campaign</th>
                <th scope="col" className="py-3 pr-4 font-medium">Countries</th>
                <th scope="col" className="py-3 pr-4 font-medium">Languages</th>
                <th scope="col" className="py-3 pr-4 text-right font-medium">Budget</th>
                <th scope="col" className="py-3 pl-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => {
                const status = STATUS[c.status] ?? STATUS.draft
                return (
                  <tr key={c.id} className="border-b border-rule align-top">
                    <td className="py-4 pr-4">
                      <Link href={`/campaigns/${c.id}`} className="font-semibold underline-offset-4 hover:underline">
                        {c.name}
                      </Link>
                      <p className="text-sm text-steel">{c.type}</p>
                    </td>
                    <td className="py-4 pr-4">{(c.countries as string[]).join(', ')}</td>
                    <td className="py-4 pr-4">{(c.languages as string[]).map((l) => LANGUAGE[l] ?? l).join(', ')}</td>
                    <td className="py-4 pr-4 text-right tabular-nums">${Number(c.budget_usd).toLocaleString('en-US')}</td>
                    <td className={`py-4 pl-4 ${status.className}`}>{status.label}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
