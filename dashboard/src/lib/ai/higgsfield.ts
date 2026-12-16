import { getServerEnv } from '../env'

const API = 'https://api.higgsfield.ai'
const MODEL = 'bytedance/seedance-2.5/image-to-video'

export type ClipParams = {
  imageUrl: string
  prompt: string
  durationSec: number
  resolution: '480p' | '720p' | '1080p'
  /** One key per intended clip. Replaying it returns the original request without a second charge. */
  idempotencyKey: string
  /** Defaults to false: Phase 1 has no voice-over, and the API default (on) adds unwanted sound. */
  generateAudio?: boolean
}

export type ClipStatus = {
  status: 'queued' | 'running' | 'done' | 'failed'
  videoUrl?: string
  error?: string
}

export type HiggsfieldOptions = {
  fetchImpl?: typeof fetch
  /** The combined KEY_ID:KEY_SECRET string. Defaults to HIGGSFIELD_API_KEY. */
  credential?: string
}

/** Thrown for an HTTP error from Higgsfield. Never contains the credential. */
export class ClipError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly retryable: boolean,
  ) {
    super(message)
    this.name = 'ClipError'
  }
}

const RETRYABLE = new Set([423, 429, 500, 503])

async function call(path: string, init: RequestInit, opts: HiggsfieldOptions): Promise<Record<string, unknown>> {
  const credential = opts.credential ?? getServerEnv().higgsfieldKey
  const doFetch = opts.fetchImpl ?? fetch
  const response = await doFetch(`${API}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', Authorization: `Key ${credential}`, ...(init.headers as object) },
  })
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    const detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail ?? 'no details')
    throw new ClipError(
      `Higgsfield request failed (HTTP ${response.status}): ${detail}`,
      response.status,
      RETRYABLE.has(response.status) || response.status >= 500,
    )
  }
  return body
}

function clipBody(p: ClipParams): string {
  return JSON.stringify({
    image_url: p.imageUrl,
    prompt: p.prompt,
    duration: p.durationSec,
    resolution: p.resolution,
    generate_audio: p.generateAudio ?? false,
  })
}

export async function startClip(p: ClipParams, opts: HiggsfieldOptions = {}): Promise<{ requestId: string }> {
  const body = await call(
    `/${MODEL}`,
    { method: 'POST', headers: { 'Idempotency-Key': p.idempotencyKey }, body: clipBody(p) },
    opts,
  )
  return { requestId: String(body.request_id) }
}

export async function getClip(requestId: string, opts: HiggsfieldOptions = {}): Promise<ClipStatus> {
  const body = await call(`/requests/${encodeURIComponent(requestId)}/status`, { method: 'GET' }, opts)
  switch (body.status) {
    case 'queued':
      return { status: 'queued' }
    case 'in_progress':
      return { status: 'running' }
    case 'completed': {
      const url = (body.video as { url?: string } | undefined)?.url
      return url ? { status: 'done', videoUrl: url } : { status: 'failed', error: 'Higgsfield finished but returned no video' }
    }
    case 'nsfw':
      return { status: 'failed', error: 'Higgsfield moderation rejected this clip' }
    case 'canceled':
      return { status: 'failed', error: 'The clip request was canceled' }
    case 'failed':
      return { status: 'failed', error: typeof body.error === 'string' ? body.error : 'Generation failed' }
    default:
      return { status: 'failed', error: `Unknown Higgsfield status: ${String(body.status)}` }
  }
}

/**
 * Price in US dollars for this clip, before paying. Seedance 2.5 answers with a text
 * description of per-second rates ("720p: $0.2647; ..."), other models answer {usd}.
 * Throws instead of returning a guess, so callers never pay blind.
 */
export async function estimateClip(p: ClipParams, opts: HiggsfieldOptions = {}): Promise<number> {
  const body = await call(`/estimate/${MODEL}`, { method: 'POST', body: clipBody(p) }, opts)

  const direct = Number(body.usd)
  if (body.usd !== undefined && Number.isFinite(direct) && direct > 0) return direct

  if (typeof body.pricing_description === 'string') {
    const rate = new RegExp(`${p.resolution}:\\s*\\$([0-9]*\\.?[0-9]+)`).exec(body.pricing_description)
    if (rate) return Number(rate[1]) * p.durationSec
  }
  throw new ClipError('Could not read the clip price from Higgsfield', 200, false)
}
