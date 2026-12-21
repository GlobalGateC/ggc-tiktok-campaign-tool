import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import type { Language, VideoScript } from '@/lib/ai/types'
import { CampaignTabs } from '../CampaignTabs'
import { ScriptEditor, type TopicDraft } from './ScriptEditor'

export const maxDuration = 60

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LANGUAGE_NAME: Record<Language, string> = { en: 'English', es: 'Spanish' }

export default async function ScriptsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const db = adminClient()
  const { data: c } = await db.from('campaigns').select('name').eq('id', id).maybeSingle()
  if (!c) notFound()

  const { data: rows } = await db.from('videos').select('topic_id, language, script, topics(title, angle)').eq('campaign_id', id).eq('status', 'script').order('created_at').order('language')
  const byTopic = new Map<string, TopicDraft>()
  for (const r of rows ?? []) {
    const topic = r.topics as unknown as { title: string; angle: string } | null
    const draft: TopicDraft = byTopic.get(r.topic_id) ?? { topicId: r.topic_id, title: topic?.title ?? 'Topic', angle: topic?.angle ?? '', scripts: [] }
    draft.scripts.push({ language: r.language as Language, name: LANGUAGE_NAME[r.language as Language], script: r.script as VideoScript })
    byTopic.set(r.topic_id, draft)
  }
  const drafts = [...byTopic.values()]

  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-4xl font-bold">{c.name}</h1>
      <CampaignTabs id={id} active="/scripts" />

      <p className="mt-8 max-w-prose text-steel">
        Read each script, change the words or what the pictures show if you want, then approve it. Only the pictures are made when you approve (about $0.70). The videos wait for your next approval, on the Pictures tab. Each language has its own script, so the Spanish can be checked and edited on its own.
      </p>

      {drafts.length === 0 ? (
        <div className="mt-10 max-w-xl">
          <p className="font-display text-2xl font-bold">No scripts waiting</p>
          <p className="mt-2 text-steel">Choose topics on the Strategy tab and the scripts show up here for your approval.</p>
          <Link href={`/campaigns/${id}/strategy`} className="mt-6 inline-block underline underline-offset-4">Go to Strategy</Link>
        </div>
      ) : (
        <div className="mt-10 space-y-16">
          {drafts.map((d) => (
            <ScriptEditor key={d.topicId} campaignId={id} draft={d} />
          ))}
        </div>
      )}
    </div>
  )
}
