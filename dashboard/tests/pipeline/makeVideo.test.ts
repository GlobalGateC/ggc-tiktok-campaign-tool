import { SCENE_COUNT as N } from '@/lib/pipeline/length'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import ffmpegStatic from 'ffmpeg-static'
import path from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { stubProviders } from '@/lib/ai/stub'
import type { StrategyInput, Topic } from '@/lib/ai/types'
import { runPipeline } from '@/lib/pipeline/makeVideo'
import type { Providers } from '@/lib/pipeline/providers'

const OUT = path.resolve(__dirname, '../../../temp/test-pipeline')
const topic: Topic = { title: 'New US tariff rules', angle: 'What importers must do', whyNow: 'Rules change Friday' }
const input: StrategyInput = { campaignType: 'tariff news', countries: ['US'], objective: 'leads', audience: 'importers', languages: ['en', 'es'], brandGuide: 'Friendly.' }
const base = { topic, input, languages: ['en', 'es'] as ('en' | 'es')[], clipCount: N, maxUsd: 20, outDir: OUT }

function spy(p: Providers) {
  const calls = { script: 0, image: 0, startClip: 0, references: [] as (boolean)[] }
  const wrapped: Providers = {
    ...p,
    script: (...a) => (calls.script++, p.script(...a)),
    image: (prompt, ref) => (calls.image++, calls.references.push(Boolean(ref)), p.image(prompt, ref)),
    startClip: (...a) => (calls.startClip++, p.startClip(...a)),
  }
  return { wrapped, calls }
}

beforeEach(() => rmSync(OUT, { recursive: true, force: true }))

describe('runPipeline', () => {
  test('a dry run writes pictures, clips, one video and subtitle file per language, scripts and cost.json, spending nothing', async () => {
    const r = await runPipeline(base, stubProviders())
    for (const f of ['picture-1.jpg', 'picture-2.jpg', 'picture-3.jpg', 'clip-1.mp4', 'clip-2.mp4', 'clip-3.mp4', 'video-en.mp4', 'video-es.mp4', 'video-en.srt', 'video-es.srt', 'scripts.json', 'cost.json']) {
      expect(existsSync(path.join(OUT, f)), f).toBe(true)
    }
    expect(r.totalUsd).toBe(0)
    expect(JSON.parse(readFileSync(path.join(OUT, 'cost.json'), 'utf8')).totalUsd).toBe(0)
  }, 120_000)

  test('pictures and clips are made once per topic and shared by both languages', async () => {
    const { wrapped, calls } = spy(stubProviders())
    await runPipeline(base, wrapped)
    expect(calls.script).toBe(2)
    expect(calls.image).toBe(N)
    expect(calls.startClip).toBe(N)
  }, 120_000)

  test('scene 1 has no reference picture, every later scene uses picture 1 as reference', async () => {
    const { wrapped, calls } = spy(stubProviders())
    await runPipeline(base, wrapped)
    expect(calls.references).toEqual([false, ...Array(N - 1).fill(true)])
  }, 120_000)

  test('with an avatar image every picture, including picture 1, uses it as the reference', async () => {
    const { wrapped, calls } = spy(stubProviders())
    const avatar = { bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/jpeg' }
    await runPipeline({ ...base, avatar }, wrapped)
    expect(calls.references).toEqual(Array(N).fill(true))
  }, 120_000)

  test('with an avatar the picture prompts name the avatar as the presenter', async () => {
    const prompts: string[] = []
    const p = stubProviders()
    const avatar = { bytes: new Uint8Array([1]), mimeType: 'image/jpeg' }
    await runPipeline({ ...base, avatar }, { ...p, image: (prompt, ref) => (prompts.push(prompt), p.image(prompt, ref)) })
    for (const prompt of prompts) expect(prompt).toMatch(/presenter.*reference image/i)
  }, 120_000)

  test('every picture prompt asks for a realistic, cinematic photograph that fills the frame', async () => {
    const prompts: string[] = []
    const p = stubProviders()
    await runPipeline(base, { ...p, image: (prompt, ref) => (prompts.push(prompt), p.image(prompt, ref)) })
    expect(prompts).toHaveLength(N)
    for (const prompt of prompts) {
      expect(prompt).toMatch(/realistic/i)
      expect(prompt).toMatch(/cinematic/i)
      expect(prompt).toMatch(/photograph/i)
      expect(prompt).toMatch(/full.frame/i)
      expect(prompt).toMatch(/modern, fresh, contemporary/i)
      expect(prompt).toMatch(/no robots/i)
      expect(prompt).toMatch(/no unreadable text/i)
    }
  }, 120_000)

  test('every prompt sent to Higgsfield asks for a realistic, cinematic image', async () => {
    const prompts: string[] = []
    const p = stubProviders()
    await runPipeline(base, { ...p, startClip: (params, ...rest) => (prompts.push(params.prompt), p.startClip(params, ...rest)) })
    expect(prompts).toHaveLength(N)
    for (const prompt of prompts) expect(prompt).toMatch(/realistic.*cinematic|cinematic.*realistic/i)
    for (const prompt of prompts) {
      expect(prompt).toMatch(/controlled dolly and tracking/i)
      expect(prompt).toMatch(/no flickering/i)
      expect(prompt).toMatch(/no visual morphing/i)
      expect(prompt).not.toMatch(/central subject/i)
    }
  }, 120_000)

  test('each scene gets its own camera move, the movement instruction comes first, and each clip is one continuous shot', async () => {
    const prompts: string[] = []
    const p = stubProviders()
    await runPipeline(base, { ...p, startClip: (params, ...rest) => (prompts.push(params.prompt), p.startClip(params, ...rest)) })
    expect(prompts).toHaveLength(N)
    expect(prompts[0]).toMatch(/slow dolly-in/i)
    expect(prompts[1]).toMatch(/lateral tracking/i)
    expect(prompts[2]).toMatch(/push-in/i)
    for (const prompt of prompts) {
      expect(prompt).toMatch(/one continuous shot/i)
      expect(prompt.search(/camera:/i)).toBeLessThan(prompt.search(/ultra-realistic/i))
    }
  }, 120_000)

  test('picture and clip prompts protect faces and hands', async () => {
    const pictures: string[] = []
    const clips: string[] = []
    const p = stubProviders()
    await runPipeline(base, {
      ...p,
      image: (prompt, ref) => (pictures.push(prompt), p.image(prompt, ref)),
      startClip: (params, ...rest) => (clips.push(params.prompt), p.startClip(params, ...rest)),
    })
    for (const prompt of [...pictures, ...clips]) expect(prompt).toMatch(/natural faces and hands/i)
  }, 120_000)

  test('every scene of every language is read aloud once, in that language, and paid for', async () => {
    const spoken: [string, string][] = []
    const p = stubProviders({ speechUsd: 0.02 })
    const r = await runPipeline(base, { ...p, speech: (text, language) => (spoken.push([language, text]), p.speech(text, language)) })
    expect(spoken).toHaveLength(2 * N)
    expect(spoken.filter(([l]) => l === 'es')).toHaveLength(N)
    expect(spoken.some(([l, t]) => l === 'es' && t.includes('Núñez'))).toBe(true)
    expect(r.costs.filter((c) => /voice/i.test(c.item))).toHaveLength(2 * N)
    expect(r.totalUsd).toBeCloseTo(2 * N * 0.02, 5)
    for (const f of ['narration-en-1.wav', `narration-en-${N}.wav`, 'narration-es-1.wav', `narration-es-${N}.wav`]) expect(existsSync(path.join(OUT, f)), f).toBe(true)
  }, 120_000)

  test('the finished videos have a sound track with the voice-over', async () => {
    await runPipeline(base, stubProviders())
    for (const language of ['en', 'es']) {
      const info = spawnSync(ffmpegStatic as string, ['-hide_banner', '-i', path.join(OUT, `video-${language}.mp4`)], { encoding: 'utf8' }).stderr
      expect(info, language).toMatch(/Audio:/)
    }
  }, 120_000)

  test('clips are asked to make background sound and the prompt forbids speech and voices', async () => {
    const sent: { prompt: string; generateAudio?: boolean }[] = []
    const p = stubProviders()
    await runPipeline(base, { ...p, startClip: (params, ...rest) => (sent.push(params), p.startClip(params, ...rest)) })
    expect(sent).toHaveLength(N)
    for (const params of sent) {
      expect(params.generateAudio).toBe(true)
      expect(params.prompt).toMatch(/no speech/i)
      expect(params.prompt).toMatch(/energetic.*music/i)
    }
  }, 120_000)

  test('a spending cap that cannot cover the voice stops the run before it is spent', async () => {
    const p = stubProviders({ clipUsd: 1, speechUsd: 1 })
    await expect(runPipeline({ ...base, maxUsd: N * 1.1 + 1 }, p)).rejects.toThrow(/Spending cap reached/)
  }, 120_000)

  test('costs add up: a picture and a clip per scene, and a voice line per scene per language', async () => {
    const r = await runPipeline(base, stubProviders({ imageUsd: 0.1, clipUsd: 1, speechUsd: 0.05 }))
    expect(r.totalUsd).toBeCloseTo(N * (0.1 + 1 + 2 * 0.05), 5)
    const saved = JSON.parse(readFileSync(path.join(OUT, 'cost.json'), 'utf8'))
    expect(saved.lines).toHaveLength(4 * N)
  }, 120_000)

  test('stops before starting any clip when the estimate would pass the cap', async () => {
    const { wrapped, calls } = spy(stubProviders({ imageUsd: 0.1, clipUsd: 1 }))
    await expect(runPipeline({ ...base, maxUsd: 2 }, wrapped)).rejects.toThrow(/spending cap/i)
    expect(calls.startClip).toBe(0)
  }, 120_000)

  test('a failed clip rejects with the reason and cost.json still records what was spent', async () => {
    const failing = stubProviders({ imageUsd: 0.1, clipUsd: 1, failClip: 2 })
    await expect(runPipeline(base, failing)).rejects.toThrow(/clip 2/i)
    const saved = JSON.parse(readFileSync(path.join(OUT, 'cost.json'), 'utf8'))
    expect(saved.totalUsd).toBeGreaterThan(0)
  }, 120_000)
})
