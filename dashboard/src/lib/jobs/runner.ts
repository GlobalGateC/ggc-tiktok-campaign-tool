import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Language, StrategyInput, Topic, VideoScript } from '../ai/types'
import type { ImageData } from '../ai/nanoBanana'
import { ClipError } from '../ai/higgsfield'
import type { JoinArgs } from '../media/join'
import { brandFiles } from '../media/brand'
import { readScenesAloud } from '../pipeline/readAloud'
import { buildSrt } from '../media/srt'
import { buildClipPrompt, buildPicturePrompt } from '../pipeline/style'
import { SCENE_COUNT, SCENE_SECONDS } from '../pipeline/length'
import type { Providers } from '../pipeline/providers'
import { checkSpend } from './budget'
import { nextJobState, type JobStep } from './state'

const CLIP_SECONDS = SCENE_SECONDS
const MAX_SCENES = SCENE_COUNT
const SIGNED_URL_SECONDS = 3600

export type ClipEntry = {
  /** Idempotency key: replaying it never pays twice. Saved before the clip is started. */
  key: string
  status: 'pending' | 'started' | 'done' | 'failed'
  requestId?: string
  /** Reserved when the clip starts, given back if it fails (failed clips are not charged). */
  usd?: number
  path?: string
  error?: string
}

/** What the runner needs to remember between runs. Plain data, stored as JSON on the job. */
export type JobState = {
  scripts?: Partial<Record<Language, VideoScript>>
  pictures?: { path: string; mime: string }[]
  /** Earlier versions of each picture, newest last, so the client can go back. */
  pictureHistory?: { path: string; mime: string }[][]
  /** Which pictures the client approved. All must be true before the clips start. */
  pictureApproved?: boolean[]
  clips?: ClipEntry[]
  /** Set when only these languages are to be rendered again from the stored clips (a voice-over edit). Cleared when done. */
  renderOnly?: Language[]
}

export type JobRow = { id: string; topic_id: string; step: JobStep; attempts: number; spent_usd: number; state: JobState }
export type JobContext = {
  topic: Topic
  input: StrategyInput
  languages: Language[]
  campaignId: string
  capUsd: number
  /** Everything spent so far on the campaign, including this job. */
  campaignSpentUsd: number
}
export type JobPatch = { step?: JobStep; status: 'queued' | 'running' | 'review' | 'done' | 'failed'; attempts?: number; state?: JobState; spent_usd?: number; error?: string | null }
export type VideoPatch = {
  status: 'waiting' | 'failed'
  script?: VideoScript
  caption?: string
  hashtags?: string[]
  file_path?: string
  srt_path?: string
  subtitles_burned?: boolean
}

export interface RunnerDeps {
  /** Atomically takes the next job (SQL `claim_next_job`), or null. */
  claimNextJob(): Promise<JobRow | null>
  loadContext(job: JobRow): Promise<JobContext>
  saveJob(id: string, patch: JobPatch): Promise<void>
  saveVideo(topicId: string, language: Language, patch: VideoPatch): Promise<void>
  failVideos(topicId: string, reason: string): Promise<void>
  providers: Providers
  store: {
    put(filePath: string, bytes: Uint8Array, mimeType: string): Promise<void>
    get(filePath: string): Promise<Uint8Array>
    signedUrl(filePath: string, expiresInSec: number): Promise<string>
  }
  join(args: JoinArgs): Promise<{ subtitlesBurned: boolean; audioMixed?: boolean }>
  now(): number
}

export type RunResult = 'idle' | 'advanced' | 'waiting' | 'failed' | 'blocked'

class SpendBlocked extends Error {}
/** A step failed; `state` is what to keep for the retry. */
class StepError extends Error {
  constructor(message: string, readonly state?: JobState) {
    super(message)
  }
}

const round3 = (n: number) => Math.round(n * 1000) / 1000
const extensionOf = (mime: string) => (mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'bin')

/** The sentence a person sees on a failed video. Never contains provider names, codes or keys. */
export function readableReason(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (error instanceof SpendBlocked) return 'This campaign reached its spending limit, so the video was not made.'
  if (/credit balance|insufficient (credit|funds|balance)|not enough credit|out of credit|top up|payment required/i.test(text)) {
    return 'The AI service account is out of credit, so the video was not made. The account owner needs to top up the balance, then click Make again.'
  }
  if (/moderation|nsfw|content/i.test(text)) return "The video service's content check rejected a picture. Click Make again, then change that picture on the Pictures tab."
  if (/timed out/i.test(text)) return 'The video took too long to make. Try again later.'
  return 'Something went wrong while making this video. Click Make again, or try a different topic.'
}

/**
 * Does one step of one job: the next queued job's picture, clips or render step.
 * Safe to call from many runs at once because `claimNextJob` hands each job to only one of them.
 */
export async function advanceOneJob(deps: RunnerDeps): Promise<RunResult> {
  const job = await deps.claimNextJob()
  if (!job) return 'idle'
  const ctx = await deps.loadContext(job)
  const started = job.spent_usd
  let spent = job.spent_usd
  const campaignSpent = () => ctx.campaignSpentUsd + (spent - started)
  const guard = (nextUsd: number) => {
    if (checkSpend(campaignSpent(), ctx.capUsd, nextUsd) === 'blocked') throw new SpendBlocked('Spending cap reached')
  }
  const charge = (usd: number) => void (spent = round3(spent + usd))

  const step = job.step
  try {
    let outcome: 'next' | 'waiting'
    let state = job.state
    if (step === 'picture') {
      state = await pictureStep(deps, job, ctx, guard, charge)
      outcome = 'next'
    } else if (step === 'clips') {
      const r = await clipsStep(deps, job, ctx, guard, charge)
      state = r.state
      outcome = r.done ? 'next' : 'waiting'
    } else {
      await renderStep(deps, job, ctx, guard, charge)
      state = { ...job.state, renderOnly: undefined }
      outcome = 'next'
    }

    if (outcome === 'waiting') {
      await deps.saveJob(job.id, { status: 'queued', state, spent_usd: spent, error: null })
      return 'waiting'
    }
    const next = nextJobState({ step, status: 'running', attempts: job.attempts }, 'succeed')
    // After the pictures the job waits for the client to look at them; the queue ignores it until she approves.
    const status = step === 'picture' ? 'review' : next.status
    await deps.saveJob(job.id, { step: next.step, status, attempts: next.attempts, state, spent_usd: spent, error: null })
    return 'advanced'
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (error instanceof SpendBlocked) {
      await deps.saveJob(job.id, { status: 'failed', spent_usd: spent, error: message })
      await deps.failVideos(job.topic_id, readableReason(error))
      return 'blocked'
    }
    const next = nextJobState({ step, status: 'running', attempts: job.attempts }, 'fail')
    const keep = error instanceof StepError && error.state ? error.state : job.state
    await deps.saveJob(job.id, { status: next.status, attempts: next.attempts, state: keep, spent_usd: spent, error: message.slice(0, 500) })
    if (next.status === 'failed') await deps.failVideos(job.topic_id, readableReason(error))
    return 'failed'
  }
}

async function pictureStep(deps: RunnerDeps, job: JobRow, ctx: JobContext, guard: (usd: number) => void, charge: (usd: number) => void): Promise<JobState> {
  const { providers } = deps
  // Scripts the client approved are used exactly as they are. Only a job without them (the command line, older jobs) writes its own.
  const approved = job.state.scripts
  const scripts: Partial<Record<Language, VideoScript>> = ctx.languages.every((l) => approved?.[l]) ? { ...approved } : {}
  if (Object.keys(scripts).length === 0) for (const language of ctx.languages) scripts[language] = await providers.script(ctx.topic, language, ctx.input)
  const visuals = (scripts.en ?? scripts[ctx.languages[0]]!).scenes.map((s) => s.visual).slice(0, MAX_SCENES)

  const pictures: { path: string; mime: string }[] = []
  let first: ImageData | undefined
  for (let i = 0; i < visuals.length; i++) {
    guard(providers.imageUsd)
    const intro = i > 0 ? 'Same person and style as the reference image. ' : ''
    const image = await providers.image(buildPicturePrompt(visuals[i], intro), i > 0 ? first : undefined)
    first ??= image
    const filePath = `jobs/${job.id}/picture-${i + 1}.${extensionOf(image.mimeType)}`
    await deps.store.put(filePath, image.bytes, image.mimeType)
    charge(providers.imageUsd)
    pictures.push({ path: filePath, mime: image.mimeType })
  }
  return { scripts, pictures }
}

async function clipsStep(
  deps: RunnerDeps,
  job: JobRow,
  ctx: JobContext,
  guard: (usd: number) => void,
  charge: (usd: number) => void,
): Promise<{ state: JobState; done: boolean }> {
  const { providers, store } = deps
  const pictures = job.state.pictures ?? []
  if (pictures.length === 0) throw new StepError('No pictures to turn into clips')
  const clips: ClipEntry[] = job.state.clips ?? pictures.map(() => ({ key: crypto.randomUUID(), status: 'pending' }))
  const state: JobState = { ...job.state, clips }

  const params = async (i: number) => ({
    imageUrl: await store.signedUrl(pictures[i].path, SIGNED_URL_SECONDS),
    prompt: buildClipPrompt((job.state.scripts?.en ?? Object.values(job.state.scripts ?? {})[0])?.scenes[i]?.visual ?? ctx.topic.title, i),
    durationSec: CLIP_SECONDS,
    resolution: '720p' as const,
    idempotencyKey: clips[i].key,
    generateAudio: true, // background ambience and music only; the voice-over is added in the render step
  })

  // 1. Start the clips that have not started. All prices are checked before the first one starts.
  const pending = clips.map((c, i) => ({ c, i })).filter(({ c }) => c.status === 'pending')
  if (pending.length > 0) {
    await deps.saveJob(job.id, { status: 'running', state }) // keys are saved before any clip starts
    const prepared = await Promise.all(pending.map(async ({ i }) => ({ i, p: await params(i) })))
    const prices = await Promise.all(prepared.map(({ p }) => providers.estimateClip(p)))
    guard(prices.reduce((a, b) => a + b, 0))
    try {
      for (const [n, { i, p }] of prepared.entries()) {
        let requestId: string
        try {
          requestId = (await providers.startClip(p)).requestId
        } catch (error) {
          if (!(error instanceof ClipError)) throw error
          // One retry with a fresh picture link, in case the first one expired.
          requestId = (await providers.startClip(await params(i))).requestId
        }
        clips[i] = { ...clips[i], status: 'started', requestId, usd: prices[n] }
        charge(prices[n])
      }
    } catch (error) {
      // Keep the clips already started: they are paid for, and the next try must not start them again.
      throw new StepError(error instanceof Error ? error.message : String(error), state)
    }
    return { state, done: false }
  }

  // 2. Check the clips that are running.
  for (const [i, c] of clips.entries()) {
    if (c.status !== 'started') continue
    const status = await providers.getClip(c.requestId!)
    if (status.status === 'done') {
      const bytes = await providers.fetchClip(status.videoUrl!)
      const filePath = `jobs/${job.id}/clip-${i + 1}.mp4`
      await store.put(filePath, bytes, 'video/mp4')
      clips[i] = { ...c, status: 'done', path: filePath }
    } else if (status.status === 'failed') {
      charge(-(c.usd ?? 0)) // failed clips are not charged by Higgsfield
      clips[i] = { ...c, status: 'failed', error: status.error ?? 'failed', usd: 0 }
    }
  }

  if (clips.every((c) => c.status === 'done')) return { state, done: true }
  if (clips.some((c) => c.status === 'started')) return { state, done: false }

  // Everything has settled and some clips failed: retry only those, with new keys.
  const reason = clips.find((c) => c.status === 'failed')?.error ?? 'failed'
  const retry: JobState = {
    ...state,
    clips: clips.map((c) => (c.status === 'failed' ? { key: crypto.randomUUID(), status: 'pending' as const } : c)),
  }
  throw new StepError(reason, retry)
}

async function renderStep(deps: RunnerDeps, job: JobRow, ctx: JobContext, guard: (usd: number) => void, charge: (usd: number) => void): Promise<void> {
  const clips = job.state.clips ?? []
  const scripts = job.state.scripts ?? {}
  const work = path.join(os.tmpdir(), `ggc-render-${job.id}`)
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  try {
    const clipFiles: string[] = []
    for (const [i, c] of clips.entries()) {
      const file = path.join(work, `clip-${i + 1}.mp4`)
      writeFileSync(file, await deps.store.get(c.path!))
      clipFiles.push(file)
    }
    const languages = job.state.renderOnly ? ctx.languages.filter((l) => job.state.renderOnly!.includes(l)) : ctx.languages
    for (const language of languages) {
      const script = scripts[language]
      if (!script) throw new StepError(`Missing ${language} script`)
      const scenes = script.scenes.slice(0, clipFiles.length)
      // The voice-over: the whole script read aloud in one go (one steady voice), cut into one piece per scene.
      // Checked against the cap before anything is paid, for the worst case (the whole script, then every line again).
      guard(deps.providers.speechUsd * (scenes.length + 1))
      const read = await readScenesAloud(deps.providers.speech, scenes.map((s) => s.narration), language)
      charge(deps.providers.speechUsd * read.calls)
      const narration = read.wavs.map((wav, i) => {
        const file = path.join(work, `narration-${language}-${i + 1}.wav`)
        writeFileSync(file, wav)
        return { file, startSec: i * CLIP_SECONDS, windowSec: CLIP_SECONDS }
      })
      const srtFile = path.join(work, `video-${language}.srt`)
      writeFileSync(srtFile, buildSrt(scenes.map((s, i) => ({ narration: s.narration, startSec: i * CLIP_SECONDS, endSec: (i + 1) * CLIP_SECONDS }))))
      const outFile = path.join(work, `video-${language}.mp4`)
      const joined = await deps.join({ clipFiles, srtFile, narration, outFile, fontsDir: path.resolve(process.cwd(), 'assets/fonts'), ...brandFiles(undefined, job.topic_id) })
      // A video without its voice is not what the team expects to review: fail the step so it is made again.
      if (joined.audioMixed === false) throw new StepError(`The ${language} voice-over could not be added to the video`)

      const base = `campaigns/${ctx.campaignId}/${job.topic_id}-${language}`
      await deps.store.put(`${base}.mp4`, new Uint8Array(readFileSync(outFile)), 'video/mp4')
      await deps.store.put(`${base}.srt`, new Uint8Array(readFileSync(srtFile)), 'application/x-subrip')
      await deps.saveVideo(job.topic_id, language, {
        status: 'waiting',
        script,
        caption: script.caption,
        hashtags: script.hashtags,
        file_path: `${base}.mp4`,
        srt_path: `${base}.srt`,
        subtitles_burned: joined.subtitlesBurned,
      })
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
