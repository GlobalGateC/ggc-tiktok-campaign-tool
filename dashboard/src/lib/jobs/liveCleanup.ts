import { deleteFiles } from '../storage/storage'
import { adminClient } from '../supabase/admin'
import type { CleanupDeps } from './cleanup'
import type { JobState } from './runner'

/** The cleanup wired to the real database and file store. */
export function liveCleanupDeps(): CleanupDeps {
  const db = adminClient()
  const topicIds = async (campaignId: string) => ((await db.from('topics').select('id').eq('campaign_id', campaignId)).data ?? []).map((t) => t.id)

  return {
    now: () => new Date(),
    retentionDays: async () => Number((await db.from('settings').select('value').eq('key', 'retention_days').maybeSingle()).data?.value ?? 30),
    endedCampaigns: async () => {
      const { data } = await db.from('campaigns').select('id, ended_at').not('ended_at', 'is', null)
      return (data ?? []).map((c) => ({ id: c.id, endedAt: c.ended_at }))
    },
    pathsFor: async (campaignId) => {
      const paths = new Set<string>()
      const { data: videos } = await db.from('videos').select('file_path, srt_path').eq('campaign_id', campaignId)
      for (const v of videos ?? []) for (const p of [v.file_path, v.srt_path]) if (p) paths.add(p)
      const { data: jobs } = await db.from('jobs').select('state').in('topic_id', await topicIds(campaignId))
      for (const j of jobs ?? []) {
        const state = (j.state ?? {}) as JobState
        for (const p of state.pictures ?? []) paths.add(p.path)
        for (const c of state.clips ?? []) if (c.path) paths.add(c.path)
      }
      return [...paths]
    },
    deleteFiles: (paths) => deleteFiles('videos', paths),
    clearReferences: async (campaignId) => {
      await db.from('videos').update({ file_path: null, srt_path: null }).eq('campaign_id', campaignId)
      const { data: jobs } = await db.from('jobs').select('id, state').in('topic_id', await topicIds(campaignId))
      for (const j of jobs ?? []) {
        const state = (j.state ?? {}) as JobState
        await db.from('jobs').update({ state: { scripts: state.scripts } }).eq('id', j.id) // keep the scripts, drop the file links
      }
    },
  }
}
