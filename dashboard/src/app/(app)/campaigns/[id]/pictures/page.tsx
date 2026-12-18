import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { signedUrl } from '@/lib/storage/storage'
import type { JobState } from '@/lib/jobs/runner'
import { brandFiles } from '@/lib/media/brand'
import { CampaignTabs } from '../CampaignTabs'
import { AutoRefresh } from '../review/AutoRefresh'
import { PictureEditor, type PictureTopic } from './PictureEditor'

export const maxDuration = 300

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PicturesPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const db = adminClient()
  const { data: c } = await db.from('campaigns').select('name').eq('id', id).maybeSingle()
  if (!c) notFound()

  const { data: jobs } = await db
    .from('jobs')
    .select('id, step, status, state, spent_usd, topic_id, topics!inner(campaign_id, title)')
    .eq('topics.campaign_id', id)
    .in('status', ['queued', 'running', 'review'])
    .order('created_at')
  const rows = jobs ?? []
  const title = (j: (typeof rows)[number]) => (j.topics as unknown as { title: string }).title
  const making = rows.filter((j) => j.status !== 'review' && j.step === 'picture')

  const endCard = brandFiles().endCardFile !== undefined
  const topics: PictureTopic[] = await Promise.all(
    rows
      .filter((j) => j.status === 'review')
      .map(async (j) => {
        const state = (j.state ?? {}) as JobState
        const en = state.scripts?.en ?? Object.values(state.scripts ?? {})[0]
        return {
          topicId: j.topic_id,
          title: title(j),
          endCard,
          scenes: await Promise.all(
            (state.pictures ?? []).map(async (p, i) => ({
              url: await signedUrl('videos', p.path, 3600),
              approved: state.pictureApproved?.[i] === true,
              hasEarlier: (state.pictureHistory?.[i]?.length ?? 0) > 0,
              description: en?.scenes[i]?.visual ?? '',
              lines: Object.values(state.scripts ?? {}).map((s) => ({ language: s!.language, text: s!.scenes[i]?.narration ?? '' })),
            })),
          ),
        }
      }),
  )

  return (
    <div className="max-w-5xl">
      <h1 className="font-display text-4xl font-bold">{c.name}</h1>
      <CampaignTabs id={id} active="/pictures" />
      <AutoRefresh active={making.length > 0} />

      <p className="mt-8 max-w-prose text-steel">
        Look at the pictures before the videos are made. Each picture becomes a 5 second clip, so this is the moment to change anything. Nothing expensive is made until you press Make the videos.
      </p>

      {making.length > 0 && (
        <div role="status" aria-live="polite" className="mt-8 max-w-prose border-l-4 border-ink pl-3">
          <p className="font-semibold">Making the pictures for: {making.map(title).join(', ')}</p>
          <p className="mt-1 text-steel">This takes about 2 to 3 minutes. The page updates by itself.</p>
          <div className="mt-3 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-rule"><div className="h-full w-1/3 animate-pulse rounded-full bg-ink" /></div>
        </div>
      )}

      {topics.length === 0 && making.length === 0 ? (
        <div className="mt-10 max-w-xl">
          <p className="font-display text-2xl font-bold">No pictures waiting</p>
          <p className="mt-2 text-steel">Approve a script on the Scripts tab. Its pictures show up here for your approval.</p>
          <Link href={`/campaigns/${id}/scripts`} className="mt-6 inline-block underline underline-offset-4">Go to Scripts</Link>
        </div>
      ) : (
        <div className="mt-10 space-y-20">
          {topics.map((t) => (
            <PictureEditor key={t.topicId} campaignId={id} topic={t} />
          ))}
        </div>
      )}
    </div>
  )
}
