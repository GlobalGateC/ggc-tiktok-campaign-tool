import { adminClient } from '../supabase/admin'
import type { DeleteDeps } from './deleteCampaign'
import { liveCleanupDeps } from './liveCleanup'

const topicIds = async (campaignId: string) =>
  ((await adminClient().from('topics').select('id').eq('campaign_id', campaignId)).data ?? []).map((t) => t.id)

/** Campaign deletion wired to the real database and file store. File listing and removal are the clean-up's own. */
export function liveDeleteDeps(): DeleteDeps {
  const db = adminClient()
  const cleanup = liveCleanupDeps()
  return {
    campaignName: async (id) => (await db.from('campaigns').select('name').eq('id', id).maybeSingle()).data?.name ?? null,
    activeJobCount: async (id) => {
      const ids = await topicIds(id)
      if (ids.length === 0) return 0
      const { count } = await db.from('jobs').select('id', { count: 'exact', head: true }).in('topic_id', ids).in('status', ['queued', 'running'])
      return count ?? 0
    },
    pathsFor: cleanup.pathsFor,
    deleteFiles: cleanup.deleteFiles,
    deleteRow: async (id) => {
      const { error } = await db.from('campaigns').delete().eq('id', id)
      if (error) throw new Error('delete failed')
    },
  }
}

/** What the confirm panel shows: how much goes with the campaign. */
export async function deleteSummary(campaignId: string): Promise<{ topics: number; videos: number; files: number }> {
  const db = adminClient()
  const count = async (table: 'topics' | 'videos') =>
    (await db.from(table).select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId)).count ?? 0
  const [topics, videos, paths] = await Promise.all([count('topics'), count('videos'), liveCleanupDeps().pathsFor(campaignId)])
  return { topics, videos, files: paths.length }
}
