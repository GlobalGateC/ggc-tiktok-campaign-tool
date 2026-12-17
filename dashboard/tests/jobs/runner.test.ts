import { describe, expect, test } from 'vitest'
import { stubProviders } from '@/lib/ai/stub'
import { ClipError } from '@/lib/ai/higgsfield'
import type { Providers } from '@/lib/pipeline/providers'
import { advanceOneJob, type JobPatch, type JobRow, type RunnerDeps, type VideoPatch } from '@/lib/jobs/runner'

/** An in-memory stand-in for the database and the file store. */
function world(opts: { providers?: Providers; capUsd?: number; campaignSpentUsd?: number; join?: RunnerDeps['join'] } = {}) {
  const job: JobRow & { status: string; error?: string } = {
    id: 'job1', topic_id: 'topic1', step: 'picture', attempts: 0, spent_usd: 0, state: {}, status: 'queued',
  }
  const videos: Record<string, VideoPatch & { fail_reason?: string }> = {}
  const files = new Map<string, Uint8Array>()
  const log = { signed: 0, put: [] as string[], joins: 0 }
  const providers = opts.providers ?? stubProviders({ imageUsd: 0.12, clipUsd: 1.5 })
  const deps: RunnerDeps = {
    claimNextJob: async () => {
      if (job.status !== 'queued') return null
      job.status = 'running'
      return { ...job, state: structuredClone(job.state) }
    },
    loadContext: async () => ({
      topic: { title: 'Tariffs', angle: 'Explain', whyNow: 'Now' },
      input: { campaignType: 'awareness', countries: ['United States'], objective: 'awareness', audience: 'importers', languages: ['en', 'es'], brandGuide: '' },
      languages: ['en', 'es'],
      campaignId: 'camp1',
      capUsd: opts.capUsd ?? 150,
      campaignSpentUsd: (opts.campaignSpentUsd ?? 0) + job.spent_usd,
    }),
    saveJob: async (_id, patch: JobPatch) => {
      Object.assign(job, patch)
    },
    saveVideo: async (_topic, language, patch) => {
      videos[language] = { ...videos[language], ...patch }
    },
    failVideos: async (_topic, reason) => {
      for (const l of ['en', 'es']) videos[l] = { status: 'failed', fail_reason: reason }
    },
    providers,
    store: {
      put: async (p, bytes) => void (files.set(p, bytes), log.put.push(p)),
      get: async (p) => files.get(p)!,
      signedUrl: async (p) => (log.signed++, `https://signed.example/${p}?n=${log.signed}`),
    },
    join: opts.join ?? (async ({ outFile }) => {
      log.joins++
      const { writeFileSync } = await import('node:fs')
      writeFileSync(outFile, 'fake mp4')
      return { subtitlesBurned: true, audioMixed: true }
    }),
    now: () => Date.now(),
  }
  return { job, videos, files, deps, log }
}

async function drain(w: ReturnType<typeof world>, max = 30) {
  const results: string[] = []
  for (let i = 0; i < max; i++) {
    const r = await advanceOneJob(w.deps)
    results.push(r)
    if (r === 'idle' || r === 'blocked') break
    if (w.job.status === 'failed' || w.job.status === 'done') break
  }
  return results
}

describe('advanceOneJob', () => {
  test('idle when nothing is queued', async () => {
    const w = world()
    w.job.status = 'done'
    expect(await advanceOneJob(w.deps)).toBe('idle')
  })

  test('a queued picture job writes scripts and 3 pictures, then moves to clips', async () => {
    const w = world()
    expect(await advanceOneJob(w.deps)).toBe('advanced')
    expect(w.job.step).toBe('clips')
    expect(w.job.status).toBe('queued')
    expect(w.job.state.pictures).toHaveLength(3)
    expect(Object.keys(w.job.state.scripts!).sort()).toEqual(['en', 'es'])
    expect(w.job.spent_usd).toBeCloseTo(0.36, 5)
    expect(w.log.put.filter((p) => p.includes('picture'))).toHaveLength(3)
  })

  test('the whole flow ends with a waiting video per language, with the Spanish text intact', async () => {
    const w = world()
    await drain(w)
    expect(w.job.status).toBe('done')
    expect(w.videos.en.status).toBe('waiting')
    expect(w.videos.es.status).toBe('waiting')
    expect(w.videos.es.script!.scenes[2].narration).toContain('Núñez')
    expect(w.videos.es.caption).toContain('Habla con un experto')
    expect(w.videos.es.file_path).toContain('camp1')
    expect(w.videos.en.file_path).not.toBe(w.videos.es.file_path)
    expect(w.job.spent_usd).toBeCloseTo(0.36 + 3 * 1.5, 5)
  })

  test('the live runner builds its picture and clip prompts from the shared style and asks for background sound only', async () => {
    const images: string[] = []
    const clips: { prompt: string; generateAudio?: boolean }[] = []
    const base = stubProviders({ imageUsd: 0, clipUsd: 1 })
    const w = world({
      providers: {
        ...base,
        image: (prompt, ref) => (images.push(prompt), base.image(prompt, ref)),
        startClip: (p) => (clips.push(p), base.startClip(p)),
      },
    })
    await drain(w)
    expect(images).toHaveLength(3)
    for (const prompt of images) {
      expect(prompt).toMatch(/anamorphic depth/i)
      expect(prompt).toMatch(/natural faces and hands/i)
      expect(prompt).toMatch(/no robots/i)
    }
    expect(clips).toHaveLength(3)
    expect(clips[0].prompt).toMatch(/slow dolly-in/i)
    expect(clips[1].prompt).toMatch(/lateral tracking/i)
    expect(clips[2].prompt).toMatch(/push-in/i)
    for (const c of clips) {
      expect(c.generateAudio).toBe(true)
      expect(c.prompt).toMatch(/no speech/i)
      expect(c.prompt).toMatch(/no flickering/i)
    }
  })

  test('the render step reads every scene aloud in its own language, pays for it, and gives the voice files to the join', async () => {
    const spoken: [string, string][] = []
    const joins: { narration?: { file: string; startSec: number; windowSec: number }[] }[] = []
    const base = stubProviders({ imageUsd: 0.12, clipUsd: 1.5, speechUsd: 0.02 })
    const w = world({
      providers: { ...base, speech: (text, language) => (spoken.push([language, text]), base.speech(text, language)) },
      join: async (args) => {
        joins.push(args)
        const { writeFileSync } = await import('node:fs')
        writeFileSync(args.outFile, 'fake mp4')
        return { subtitlesBurned: true, audioMixed: true }
      },
    })
    await drain(w)
    expect(w.job.status).toBe('done')
    expect(spoken).toHaveLength(6)
    expect(spoken.filter(([l]) => l === 'es')).toHaveLength(3)
    expect(joins).toHaveLength(2)
    for (const j of joins) {
      expect(j.narration).toHaveLength(3)
      expect(j.narration!.map((n) => n.startSec)).toEqual([0, 5, 10])
      expect(j.narration!.every((n) => n.windowSec === 5)).toBe(true)
    }
    expect(w.job.spent_usd).toBeCloseTo(0.36 + 4.5 + 0.12, 5)
  })

  test('a spending cap that cannot cover the voice blocks the render and fails the videos with the cap message', async () => {
    const w = world({ capUsd: 4.9, providers: stubProviders({ imageUsd: 0.12, clipUsd: 1.5, speechUsd: 0.02 }) })
    const results = await drain(w)
    expect(results).toContain('blocked')
    expect(w.videos.en.status).toBe('failed')
    expect(w.videos.en.fail_reason).toMatch(/spending limit/i)
  })

  test('clips are started once and polled on later runs, not restarted', async () => {
    let starts = 0
    const base = stubProviders({ imageUsd: 0, clipUsd: 1 })
    const w = world({ providers: { ...base, startClip: (p) => (starts++, base.startClip(p)) } })
    await advanceOneJob(w.deps) // picture
    expect(await advanceOneJob(w.deps)).toBe('waiting') // starts clips
    expect(starts).toBe(3)
    await drain(w)
    expect(starts).toBe(3)
    expect(w.job.status).toBe('done')
  })

  test('a failed clip is retried alone: finished clips are not paid for twice', async () => {
    const base = stubProviders({ imageUsd: 0, clipUsd: 1, failClip: 2 })
    let starts = 0
    const w = world({ providers: { ...base, startClip: (p) => (starts++, base.startClip(p)) } })
    await drain(w, 12)
    // clip 2 fails on its first request (stub id stub-2); retried clips get new ids, so they succeed
    expect(starts).toBe(4)
    expect(w.job.status).toBe('done')
    expect(w.job.spent_usd).toBeCloseTo(3, 5)
  })

  test('three failures in a row end the job, mark both videos failed with a readable reason, and stop paying', async () => {
    const base = stubProviders({ imageUsd: 0, clipUsd: 1 })
    let starts = 0
    const failing: Providers = {
      ...base,
      startClip: async (p) => (starts++, base.startClip(p)),
      getClip: async () => ({ status: 'failed', error: 'Higgsfield moderation rejected this clip' }),
    }
    const w = world({ providers: failing })
    await drain(w, 40)
    expect(w.job.status).toBe('failed')
    expect(w.job.attempts).toBe(3)
    expect(starts).toBe(9) // 3 clips x 3 tries, then nothing more
    expect(w.job.spent_usd).toBe(0) // failed clips are not charged
    expect(w.videos.en.status).toBe('failed')
    expect(w.videos.en.fail_reason).toMatch(/content check|rejected/i)
    expect(w.videos.en.fail_reason).not.toMatch(/Higgsfield|HTTP|stack/i)
    const again = await advanceOneJob(w.deps)
    expect(again).toBe('idle')
  })

  test('when the cap would be passed, nothing is called and the result is blocked', async () => {
    const base = stubProviders({ imageUsd: 0.12, clipUsd: 1 })
    let calls = 0
    const counting: Providers = { ...base, image: async (...a) => (calls++, base.image(...a)), script: async (...a) => (calls++, base.script(...a)) }
    const w = world({ providers: counting, capUsd: 0.1 })
    expect(await advanceOneJob(w.deps)).toBe('blocked')
    expect(w.job.status).toBe('failed')
    expect(w.videos.en.fail_reason).toMatch(/spending limit/i)
    expect(calls).toBeLessThanOrEqual(2) // only the two scripts (pennies); no picture was paid
    expect(w.log.put).toHaveLength(0)
  })

  test('the clip price is checked against the cap before any clip starts', async () => {
    const base = stubProviders({ imageUsd: 0, clipUsd: 2 })
    let starts = 0
    const w = world({ providers: { ...base, startClip: (p) => (starts++, base.startClip(p)) }, capUsd: 5 })
    await drain(w)
    expect(starts).toBe(0)
    expect(w.job.status).toBe('failed')
  })

  test('an expired picture link on the first start triggers one retry with a fresh link', async () => {
    const base = stubProviders({ imageUsd: 0, clipUsd: 1 })
    const urls: string[] = []
    let first = true
    const w = world({
      providers: {
        ...base,
        startClip: async (p) => {
          urls.push(p.imageUrl)
          if (first) {
            first = false
            throw new ClipError('image url expired', 403, false)
          }
          return base.startClip(p)
        },
      },
    })
    await drain(w)
    expect(w.job.status).toBe('done')
    expect(urls[0]).not.toBe(urls[1])
    expect(urls[0].split('?')[0]).toBe(urls[1].split('?')[0])
  })
})
