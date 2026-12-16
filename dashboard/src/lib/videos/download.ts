import { zipSync } from 'fflate'
import type { TeamUser } from '../auth/guard'
import { canDownload, type VideoStatus } from './access'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LINK_SECONDS = 120

export type DownloadDeps = {
  getUser(): Promise<TeamUser | null>
  getVideo(id: string): Promise<{ id: string; status: VideoStatus; language: string; file_path: string | null; srt_path: string | null; campaign_name: string } | null>
  signedUrl(filePath: string, expiresInSec: number, downloadName: string): Promise<string>
  listApproved(campaignId: string): Promise<{ language: string; topic_title: string; file_path: string }[]>
  read(filePath: string): Promise<Uint8Array>
}

const json = (status: number, error: string) => Response.json({ error }, { status })

/** Plain ASCII file name: no accents, spaces or symbols, so it opens everywhere. */
export function slugify(text: string): string {
  const slug = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)
  return slug || 'video'
}

/** One video. The rule lives in `canDownload`; this is the only place a download link is created. */
export async function handleVideoDownload(deps: DownloadDeps, id: string, file: string | null): Promise<Response> {
  const user = await deps.getUser()
  if (!user) return json(401, 'Sign in to download videos.')
  if (!UUID.test(id)) return json(404, 'Video not found.')
  const video = await deps.getVideo(id)
  if (!video) return json(404, 'Video not found.')
  if (!canDownload(video, user)) return json(403, 'Only approved videos can be downloaded. Approve this video first.')
  const filePath = file === 'srt' ? video.srt_path : video.file_path
  if (!filePath) return json(404, 'This file does not exist.')
  const name = `${slugify(video.campaign_name)}-${video.language}.${file === 'srt' ? 'srt' : 'mp4'}`
  return new Response(null, { status: 302, headers: { location: await deps.signedUrl(filePath, LINK_SECONDS, name) } })
}

/** All approved videos of a campaign as one zip. Never includes anything that is not approved. */
export async function handleCampaignZip(deps: DownloadDeps, campaignId: string): Promise<Response> {
  const user = await deps.getUser()
  if (!user) return json(401, 'Sign in to download videos.')
  if (!UUID.test(campaignId)) return json(404, 'Campaign not found.')
  const approved = await deps.listApproved(campaignId)
  if (approved.length === 0) return json(404, 'There are no approved videos in this campaign yet.')

  const files: Record<string, Uint8Array> = {}
  for (const v of approved) {
    const base = `${slugify(v.topic_title)}-${v.language}`
    let name = `${base}.mp4`
    for (let n = 2; files[name]; n++) name = `${base}-${n}.mp4`
    files[name] = await deps.read(v.file_path)
  }
  // Video files are already compressed, so storing them uncompressed is faster and just as small.
  const zip = zipSync(files, { level: 0 })
  return new Response(zip as unknown as BodyInit, {
    status: 200,
    headers: { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="approved-videos.zip"' },
  })
}
