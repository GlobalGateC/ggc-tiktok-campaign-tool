import { unzipSync } from 'fflate'
import { describe, expect, test } from 'vitest'
import type { TeamUser } from '@/lib/auth/guard'
import { handleCampaignZip, handleVideoDownload, type DownloadDeps } from '@/lib/videos/download'
import type { VideoStatus } from '@/lib/videos/access'

const ID = '11111111-1111-4111-8111-111111111111'
const CAMPAIGN = '22222222-2222-4222-8222-222222222222'
const user: TeamUser = { id: 'u1', email: 'a@b.co', role: 'approver' }

function deps(over: Partial<DownloadDeps> & { status?: VideoStatus; user?: TeamUser | null } = {}): DownloadDeps {
  return {
    getUser: async () => (over.user === undefined ? user : over.user),
    getVideo: async () => ({ id: ID, status: over.status ?? 'approved', language: 'es', file_path: 'campaigns/c/t-es.mp4', srt_path: 'campaigns/c/t-es.srt', campaign_name: 'Test' }),
    signedUrl: async (p) => `https://files.example/${p}?token=abc`,
    listApproved: async () => [
      { language: 'en', topic_title: 'Tariffs', file_path: 'a-en.mp4' },
      { language: 'es', topic_title: 'Aranceles ¿qué?', file_path: 'a-es.mp4' },
    ],
    read: async (p) => new TextEncoder().encode(`bytes of ${p}`),
    ...over,
  }
}

describe('GET /api/videos/:id/download', () => {
  test('approved: a short-lived redirect to the file', async () => {
    const r = await handleVideoDownload(deps(), ID, null)
    expect(r.status).toBe(302)
    expect(r.headers.get('location')).toContain('campaigns/c/t-es.mp4')
  })

  test('approved with ?file=srt: redirect to the subtitle file', async () => {
    const r = await handleVideoDownload(deps(), ID, 'srt')
    expect(r.headers.get('location')).toContain('t-es.srt')
  })

  test.each(['working', 'waiting', 'rejected', 'failed'] as VideoStatus[])('%s: 403 and no link', async (status) => {
    const r = await handleVideoDownload(deps({ status }), ID, null)
    expect(r.status).toBe(403)
    expect(r.headers.get('location')).toBeNull()
    expect(await r.text()).not.toContain('files.example')
  })

  test('signed out: 401', async () => {
    expect((await handleVideoDownload(deps({ user: null }), ID, null)).status).toBe(401)
  })

  test('unknown video, or something that is not an id: 404', async () => {
    expect((await handleVideoDownload(deps({ getVideo: async () => null }), ID, null)).status).toBe(404)
    expect((await handleVideoDownload(deps(), 'not-a-uuid', null)).status).toBe(404)
  })

  test('after the caption of an approved video is edited it is waiting again, so the download is 403', async () => {
    const { afterEdit } = await import('@/lib/videos/access')
    const status = afterEdit({ status: 'approved' })
    expect((await handleVideoDownload(deps({ status }), ID, null)).status).toBe(403)
  })
})

describe('GET /api/campaigns/:id/download', () => {
  test('a zip with the approved videos only, files named in plain ASCII', async () => {
    const r = await handleCampaignZip(deps(), CAMPAIGN)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('application/zip')
    const files = unzipSync(new Uint8Array(await r.arrayBuffer()))
    expect(Object.keys(files).sort()).toEqual(['aranceles-que-es.mp4', 'tariffs-en.mp4'].sort())
    expect(new TextDecoder().decode(files['tariffs-en.mp4'])).toBe('bytes of a-en.mp4')
  })

  test('nothing approved: a plain 404 message, no empty zip', async () => {
    const r = await handleCampaignZip(deps({ listApproved: async () => [] }), CAMPAIGN)
    expect(r.status).toBe(404)
    expect((await r.json()).error).toMatch(/no approved videos/i)
  })

  test('signed out: 401', async () => {
    expect((await handleCampaignZip(deps({ user: null }), CAMPAIGN)).status).toBe(401)
  })
})
