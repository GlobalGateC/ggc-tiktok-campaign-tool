import Link from 'next/link'
import { notFound } from 'next/navigation'

import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { parsePeopleMix, PEOPLE_MIX_LABELS } from '@/lib/campaign/peopleMix'
import { CampaignTabs } from '../CampaignTabs'
import { GenerateButton, PickForm } from './Forms'

export const maxDuration = 60

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function StrategyPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const db = adminClient()
  const { data: c } = await db.from('campaigns').select('*').eq('id', id).maybeSingle()
  if (!c) notFound()
  const { data: topics } = await db.from('topics').select('id, title, angle, why_now, picked').eq('campaign_id', id).order('created_at')
  const open = (topics ?? []).filter((t) => !t.picked).map((t) => ({ id: t.id, title: t.title, angle: t.angle, whyNow: t.why_now }))
  const picked = (topics ?? []).filter((t) => t.picked)

  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-4xl font-bold">{c.name}</h1>
      <CampaignTabs id={id} active="/strategy" />
      <p className="mt-4 text-steel">People in the videos: {PEOPLE_MIX_LABELS[parsePeopleMix(c.people_mix)]}</p>

      {picked.length > 0 && (
        <section aria-labelledby="made" className="mt-10">
          <h2 id="made" className="font-display text-2xl font-bold">Scripts written</h2>
          <p className="mt-2 text-steel">
            Step 2: read and approve them on the <Link href={`/campaigns/${id}/scripts`} className="underline underline-offset-4">Scripts tab</Link>. Approved topics are made into videos you can follow on the Review tab.
          </p>
          <ul className="mt-4 border-t-2 border-ink">
            {picked.map((t) => (
              <li key={t.id} className="border-b border-rule py-4">
                <p className="font-semibold">{t.title}</p>
                <p className="text-steel">{t.angle}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="ideas" className="mt-12">
        <h2 id="ideas" className="font-display text-2xl font-bold">Topic ideas</h2>
        {open.length === 0 ? (
          <div className="mt-4 max-w-xl border-t-2 border-ink pt-6">
            <p className="mb-6 text-steel">
              The AI reads your goal, countries and audience, then suggests timely topics for short videos. You choose which ones to make.
            </p>
            <GenerateButton campaignId={id} label="Suggest topics" />
          </div>
        ) : (
          <>
            <p className="mb-6 mt-2 max-w-prose text-steel">Step 1: tick the topics you want as videos. A good rhythm is to post two or three a week, spread across the days.</p>
            <PickForm campaignId={id} topics={open} />
            <div className="mt-10"><GenerateButton campaignId={id} label="Replace these with new ideas" /></div>
          </>
        )}
      </section>
    </div>
  )
}
