import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { signedUrl } from '@/lib/storage/storage'
import { CampaignTabs } from '../CampaignTabs'
import { AutoRefresh } from './AutoRefresh'
import { progressNote } from '@/lib/jobs/progress'
import { VideoCard, type CardVideo } from './VideoCard'
import { canRemakeVoice, voiceWordLimit } from '@/lib/videos/voiceEdit'
import type { JobState } from '@/lib/jobs/runner'
import type { Language, VideoScript } from '@/lib/ai/types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LANGUAGES = [['en', 'English'], ['es', 'Español']] as const
const COUNTS = [
  ['approved', 'Approved', 'text-stamp'],
  ['waiting', 'Waiting', 'text-hold'],
  ['rejected', 'Rejected', 'text-reject'],
  ['working', 'Being made', 'text-steel'],
  ['failed', 'Failed', 'text-reject'],
] as const

export default async function ReviewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string }> }) {
  await requireUser()
  const { id } = await params
  const { lang } = await searchParams
  if (!UUID.test(id)) notFound()
  const db = adminClient()
  const { data: c } = await db.from('campaigns').select('name, languages').eq('id', id).maybeSingle()
  if (!c) notFound()

  const languages = LANGUAGES.filter(([code]) => (c.languages as string[]).includes(code))
  const active = languages.find(([code]) => code === lang)?.[0] ?? languages[0][0]

  const { data: rows } = await db.from('videos').select('id, topic_id, language, status, caption, hashtags, file_path, srt_path, reject_reason, fail_reason, script, topics(title)').eq('campaign_id', id).neq('status', 'script').order('created_at').order('id')
  const all = rows ?? []

  // Topics whose clips are all stored: their voice-over can be made again without paying for any clip.
  const { data: stateRows } = await db.from('jobs').select('topic_id, status, state, topics!inner(campaign_id)').eq('topics.campaign_id', id)
  const remakable = new Set((stateRows ?? []).filter((j) => j.status === 'done' && canRemakeVoice((j.state ?? {}) as JobState)).map((j) => j.topic_id as string))

  // Topics whose pictures wait for approval: their videos are marked "working" but nothing is being made.
  const held = new Set((stateRows ?? []).filter((j) => j.status === 'review').map((j) => j.topic_id as string))
  const onPictures = (v: (typeof all)[number]) => v.status === 'working' && held.has(v.topic_id)
  const counts = Object.fromEntries(COUNTS.map(([s]) => [s, all.filter((v) => v.language === active && v.status === s && !onPictures(v)).length]))

  const cards: CardVideo[] = await Promise.all(
    all
      .filter((v) => v.language === active)
      .map(async (v) => ({
        id: v.id,
        title: (v.topics as unknown as { title: string } | null)?.title ?? 'Video',
        status: v.status,
        caption: v.caption ?? '',
        hashtags: v.hashtags ?? [],
        videoUrl: v.file_path && v.status !== 'failed' ? await signedUrl('videos', v.file_path, 1800) : null,
        hasSrt: Boolean(v.srt_path),
        rejectReason: v.reject_reason,
        failReason: v.fail_reason,
        voice:
          remakable.has(v.topic_id) && (v.status === 'waiting' || v.status === 'approved' || v.status === 'rejected')
            ? { lines: ((v.script as VideoScript | null)?.scenes ?? []).map((s) => s.narration), maxWords: voiceWordLimit(v.language as Language) }
            : null,
        picturesHref: onPictures(v) ? `/campaigns/${id}/pictures` : null,
      })),
  )
  const { data: jobRows } = await db.from('jobs').select('step, status, topics!inner(campaign_id)').eq('topics.campaign_id', id).in('status', ['queued', 'running'])
  const waitingPictures = held.size
  const steps = ['picture', 'clips', 'render']
  const activeJobs = jobRows ?? []
  const earliest = activeJobs.map((j) => j.step as string).sort((a, b) => steps.indexOf(a) - steps.indexOf(b))[0]
  const approvedTotal = all.filter((v) => v.status === 'approved' && v.file_path).length

  return (
    <div className="max-w-5xl">
      <h1 className="font-display text-4xl font-bold">{c.name}</h1>
      <CampaignTabs id={id} active="/review" />
      <AutoRefresh active={all.some((v) => v.status === 'working' && !held.has(v.topic_id))} />

      {waitingPictures > 0 && (
        <p role="status" className="mt-8 max-w-prose border-l-4 border-hold pl-3">
          {waitingPictures} topic{waitingPictures === 1 ? ' is' : 's are'} waiting on the Pictures tab. Their videos are made only after you press Make the videos.{' '}
          <Link href={`/campaigns/${id}/pictures`} className="underline underline-offset-4">Go to Pictures</Link>
        </p>
      )}

      {activeJobs.length > 0 && (
        <div role="status" aria-live="polite" className="mt-8 max-w-prose border-l-4 border-ink pl-3">
          <p className="font-semibold">
            Making {activeJobs.length} {activeJobs.length === 1 ? 'topic' : 'topics'}, in English and Spanish. This takes about 10 to 15 minutes.
          </p>
          <p className="mt-1 text-steel">{progressNote(earliest)}</p>
          <div className="mt-3 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-rule">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-ink" />
          </div>
          <p className="mt-2 text-sm text-steel">You can leave this page. The videos appear here when they are ready.</p>
        </div>
      )}

      <p className="mt-8 max-w-prose border-l-4 border-hold pl-3">
        These videos are made with AI. When you post one on TikTok, switch on TikTok&apos;s AI-generated content label.
      </p>

      <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
        <div role="tablist" aria-label="Language" className="flex gap-6">
          {languages.map(([code, label]) => (
            <Link key={code} href={`/campaigns/${id}/review?lang=${code}`} aria-current={code === active ? 'page' : undefined} className={`border-b-2 pb-1 text-lg ${code === active ? 'border-ink font-semibold' : 'border-transparent text-steel hover:text-ink'}`}>
              {label}
            </Link>
          ))}
        </div>
        {approvedTotal > 0 && (
          <a href={`/api/campaigns/${id}/download`} className="rounded-[3px] border border-ink px-4 py-2 font-medium hover:bg-ink hover:text-sheet">
            Download all approved ({approvedTotal})
          </a>
        )}
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-rule py-4 sm:grid-cols-5">
        {COUNTS.map(([status, label, color]) => (
          <div key={status}>
            <dt className="text-sm text-steel">{label}</dt>
            <dd className={`font-display text-3xl font-bold tabular-nums ${color}`}>{counts[status]}</dd>
          </div>
        ))}
      </dl>

      {cards.length === 0 ? (
        <div className="mt-10 max-w-xl">
          <p className="font-display text-2xl font-bold">No videos yet</p>
          <p className="mt-2 text-steel">Choose topics on the Strategy tab, approve their scripts on the Scripts tab and their pictures on the Pictures tab. The videos show up here as they finish.</p>
          <Link href={`/campaigns/${id}/strategy`} className="mt-6 inline-block underline underline-offset-4">Go to Strategy</Link>
        </div>
      ) : (
        <div className="mt-2">
          {cards.map((video) => (
            <VideoCard key={video.id} video={video} />
          ))}
        </div>
      )}
    </div>
  )
}
