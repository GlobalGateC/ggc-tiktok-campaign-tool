import { stubProviders } from '../ai/stub'
import { getServerEnv } from '../env'
import { joinClips } from '../media/join'
import { liveProviders } from '../pipeline/providers'
import { signedUrl, uploadFile } from '../storage/storage'
import { adminClient } from '../supabase/admin'
import type { JobContext, JobRow, RunnerDeps } from './runner'

const BUCKET = 'videos'

/** The runner wired to the real database, file store and (unless AI_MODE=stub) the real AI services. */
export function liveRunnerDeps(): RunnerDeps {
  const db = adminClient()
  const { aiMode, supabaseUrl, supabaseSecretKey } = getServerEnv()

  return {
    claimNextJob: async () => {
      const { data, error } = await db.rpc('claim_next_job')
      if (error) throw new Error(`Could not claim a job: ${error.message}`)
      const row = (data as JobRow[] | null)?.[0]
      return row ? { ...row, spent_usd: Number(row.spent_usd), state: row.state ?? {} } : null
    },

    loadContext: async (job): Promise<JobContext> => {
      const { data: topic, error } = await db.from('topics').select('title, angle, why_now, campaign_id').eq('id', job.topic_id).single()
      if (error || !topic) throw new Error('Topic not found')
      const { data: c } = await db.from('campaigns').select('*').eq('id', topic.campaign_id).single()
      if (!c) throw new Error('Campaign not found')
      const { data: guide } = await db.from('settings').select('value').eq('key', 'brand_guide').maybeSingle()
      const { data: cap } = await db.from('settings').select('value').eq('key', 'campaign_cap_usd').maybeSingle()
      const { data: ids } = await db.from('topics').select('id').eq('campaign_id', topic.campaign_id)
      const { data: spentRows } = await db.from('jobs').select('spent_usd').in('topic_id', (ids ?? []).map((t) => t.id))
      return {
        topic: { title: topic.title, angle: topic.angle, whyNow: topic.why_now },
        input: {
          campaignType: c.type,
          countries: c.countries,
          objective: c.objective,
          audience: c.audience,
          languages: c.languages,
          brandGuide: typeof guide?.value === 'string' ? guide.value : '',
        },
        languages: c.languages,
        campaignId: c.id,
        capUsd: Number(cap?.value ?? 150),
        campaignSpentUsd: (spentRows ?? []).reduce((sum, r) => sum + Number(r.spent_usd), 0),
      }
    },

    saveJob: async (id, patch) => {
      const { error } = await db.from('jobs').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
      if (error) throw new Error(`Could not save the job: ${error.message}`)
    },

    saveVideo: async (topicId, language, patch) => {
      const { error } = await db.from('videos').update({ ...patch, updated_at: new Date().toISOString() }).eq('topic_id', topicId).eq('language', language)
      if (error) throw new Error(`Could not save the video: ${error.message}`)
    },

    failVideos: async (topicId, reason) => {
      await db.from('videos').update({ status: 'failed', fail_reason: reason, updated_at: new Date().toISOString() }).eq('topic_id', topicId).eq('status', 'working')
    },

    providers: aiMode === 'stub' ? stubProviders({ imageUsd: 0.12, clipUsd: 1.5 }) : liveProviders(),

    store: {
      put: (filePath, bytes, mimeType) => uploadFile(BUCKET, filePath, bytes, mimeType),
      get: async (filePath) => {
        const url = await signedUrl(BUCKET, filePath, 300)
        const response = await fetch(url)
        if (!response.ok) throw new Error(`Could not read a stored file (HTTP ${response.status})`)
        return new Uint8Array(await response.arrayBuffer())
      },
      signedUrl: (filePath, seconds) => signedUrl(BUCKET, filePath, seconds),
    },

    join: (args) => joinClips(args),
    now: () => Date.now(),
  }
}
