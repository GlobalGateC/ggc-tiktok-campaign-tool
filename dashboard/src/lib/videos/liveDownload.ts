import { signedUrl } from '../storage/storage'
import { adminClient } from '../supabase/admin'
import { getTeamUser } from '../supabase/server'
import type { DownloadDeps } from './download'

const BUCKET = 'videos'

/** The download rules wired to the real database and file store. */
export function liveDownloadDeps(): DownloadDeps {
  const db = adminClient()
  return {
    getUser: () => getTeamUser(),
    getVideo: async (id) => {
      const { data } = await db.from('videos').select('id, status, language, file_path, srt_path, campaigns(name)').eq('id', id).maybeSingle()
      if (!data) return null
      const campaign = data.campaigns as unknown as { name: string } | null
      return { id: data.id, status: data.status, language: data.language, file_path: data.file_path, srt_path: data.srt_path, campaign_name: campaign?.name ?? 'campaign' }
    },
    signedUrl: async (filePath, seconds, downloadName) => `${await signedUrl(BUCKET, filePath, seconds)}&download=${encodeURIComponent(downloadName)}`,
    listApproved: async (campaignId) => {
      const { data } = await db.from('videos').select('language, file_path, topics(title)').eq('campaign_id', campaignId).eq('status', 'approved').order('created_at')
      return (data ?? []).filter((v) => v.file_path).map((v) => ({ language: v.language, file_path: v.file_path as string, topic_title: (v.topics as unknown as { title: string } | null)?.title ?? 'video' }))
    },
    read: async (filePath) => {
      const response = await fetch(await signedUrl(BUCKET, filePath, 300))
      if (!response.ok) throw new Error(`Could not read a stored file (HTTP ${response.status})`)
      return new Uint8Array(await response.arrayBuffer())
    },
  }
}
