import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { ImageData } from '../ai/nanoBanana'
import { buildClipPrompt, buildPicturePrompt } from './style'
import type { Language, StrategyInput, Topic, VideoScript } from '../ai/types'
import { checkSpend } from '../jobs/budget'
import { brandFiles } from '../media/brand'
import { readScenesAloud } from './readAloud'
import { joinClips } from '../media/join'
import { buildSrt } from '../media/srt'
import type { Providers } from './providers'
import { SCENE_SECONDS } from './length'

export type PipelineOptions = {
  topic: Topic
  input: StrategyInput
  languages: Language[]
  clipCount: number
  maxUsd: number
  outDir: string
  durationSec?: number
  resolution?: '480p' | '720p' | '1080p'
  fontsDir?: string
  /** The approved avatar. When given, every picture uses it as the reference so the presenter looks the same in every scene. */
  avatar?: ImageData
}

export type CostLine = { item: string; usd: number }

export type PipelineResult = {
  files: string[]
  costs: CostLine[]
  totalUsd: number
  subtitlesBurned: Partial<Record<Language, boolean>>
}

const extensionOf = (mime: string) => (mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'bin')
const dollars = (n: number) => `USD ${n.toFixed(2)}`

/**
 * One topic to finished videos: scripts, one picture per scene, one clip per picture, then one
 * video and subtitle file per language. Pictures and clips are made once and shared by all languages.
 * Every paid step is checked against `maxUsd` first; the clip prices are checked together before any clip starts.
 * `cost.json` is always written, even on failure.
 */
export async function runPipeline(
  opts: PipelineOptions,
  providers: Providers,
  log: (message: string) => void = () => {},
): Promise<PipelineResult> {
  const durationSec = opts.durationSec ?? SCENE_SECONDS
  const resolution = opts.resolution ?? '720p'
  const costs: CostLine[] = []
  const files: string[] = []
  const subtitlesBurned: Partial<Record<Language, boolean>> = {}
  let spent = 0

  const spend = (item: string, usd: number) => {
    costs.push({ item, usd })
    spent += usd
  }
  const guard = (nextUsd: number, what: string) => {
    if (checkSpend(spent, opts.maxUsd, nextUsd) === 'blocked') {
      throw new Error(`Spending cap reached: ${what} would bring the total to ${dollars(spent + nextUsd)} (cap ${dollars(opts.maxUsd)})`)
    }
  }
  const write = (name: string, data: string | Uint8Array) => {
    const file = path.join(opts.outDir, name)
    writeFileSync(file, data)
    files.push(file)
    return file
  }

  mkdirSync(opts.outDir, { recursive: true })
  try {
    // 1. Scripts (one per language)
    const scripts: Partial<Record<Language, VideoScript>> = {}
    for (const language of opts.languages) {
      log(`writing ${language} script`)
      scripts[language] = await providers.script(opts.topic, language, opts.input)
    }
    write('scripts.json', JSON.stringify(scripts, null, 2))
    const visuals = (scripts.en ?? scripts[opts.languages[0]]!).scenes.map((s) => s.visual)

    // 2. One picture per scene. Scene 1 sets the character, later scenes use it as the reference.
    const pictures: ImageData[] = []
    for (let i = 0; i < opts.clipCount; i++) {
      guard(providers.imageUsd, `picture ${i + 1}`)
      log(`making picture ${i + 1}`)
      const intro = opts.avatar
        ? 'The presenter is the person in the reference image: keep the same face, hair and clothing. '
        : i > 0
          ? 'Same person and style as the reference image. '
          : ''
      const prompt = buildPicturePrompt(visuals[i], intro)
      const reference = opts.avatar ?? (i > 0 ? pictures[0] : undefined)
      const image = await providers.image(prompt, reference)
      spend(`picture ${i + 1}`, providers.imageUsd)
      pictures.push(image)
      write(`picture-${i + 1}.${extensionOf(image.mimeType)}`, image.bytes)
    }

    // 3. Price all clips together before starting any of them.
    const slug = path.basename(opts.outDir)
    const params = await Promise.all(
      pictures.map(async (image, i) => ({
        imageUrl: await providers.publicUrl(`pipeline/${slug}/picture-${i + 1}.${extensionOf(image.mimeType)}`, image),
        prompt: buildClipPrompt(visuals[i], i),
        generateAudio: true, // background ambience and music only; the voice-over is added below
        durationSec,
        resolution,
        idempotencyKey: crypto.randomUUID(),
      })),
    )
    const estimates = await Promise.all(params.map((p) => providers.estimateClip(p)))
    guard(estimates.reduce((a, b) => a + b, 0), 'the clips')

    // 4. Start every clip, then wait for all of them. Failed clips are not charged.
    log(`starting ${params.length} clips`)
    const started = await Promise.all(params.map((p) => providers.startClip(p)))
    const results = await Promise.allSettled(
      started.map(async ({ requestId }, i) => {
        let delay = 2000
        const deadline = Date.now() + 15 * 60_000
        for (;;) {
          const status = await providers.getClip(requestId)
          if (status.status === 'done') {
            write(`clip-${i + 1}.mp4`, await providers.fetchClip(status.videoUrl!))
            spend(`clip ${i + 1}`, estimates[i])
            log(`clip ${i + 1} ready`)
            return
          }
          if (status.status === 'failed') throw new Error(`Clip ${i + 1}: ${status.error ?? 'failed'}`)
          if (Date.now() > deadline) throw new Error(`Clip ${i + 1}: timed out after 15 minutes`)
          await providers.sleep(delay)
          delay = Math.min(delay * 1.5, 10_000)
        }
      }),
    )
    const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (failure) throw failure.reason

    // 5. One voice-over, one subtitle file and one video per language.
    const clipFiles = pictures.map((_, i) => path.join(opts.outDir, `clip-${i + 1}.mp4`))
    for (const language of opts.languages) {
      const script = scripts[language]!
      const scenes = script.scenes.slice(0, clipFiles.length)
      guard(providers.speechUsd * (scenes.length + 1), `the ${language} voice-over`)
      log(`reading the ${language} script aloud`)
      const read = await readScenesAloud(providers.speech, scenes.map((s) => s.narration), language)
      spend(`voice ${language}`, providers.speechUsd * read.calls)
      const narration = read.wavs.map((wav, i) => ({ file: write(`narration-${language}-${i + 1}.wav`, wav), startSec: i * durationSec, windowSec: durationSec }))
      const srt = write(
        `video-${language}.srt`,
        buildSrt(scenes.map((s, i) => ({ narration: s.narration, startSec: i * durationSec, endSec: (i + 1) * durationSec }))),
      )
      const outFile = path.join(opts.outDir, `video-${language}.mp4`)
      const joined = await joinClips({ clipFiles, srtFile: srt, narration, outFile, fontsDir: opts.fontsDir, ...brandFiles() })
      files.push(outFile)
      subtitlesBurned[language] = joined.subtitlesBurned
      log(`video-${language}.mp4 ready (subtitles ${joined.subtitlesBurned ? 'burned in' : 'separate file only'}, voice-over ${joined.audioMixed ? 'mixed in' : 'NOT added'})`)
    }
  } finally {
    const totalUsd = Math.round(spent * 1000) / 1000
    write('cost.json', JSON.stringify({ totalUsd, lines: costs }, null, 2))
  }

  const totalUsd = Math.round(spent * 1000) / 1000
  return { files, costs, totalUsd, subtitlesBurned }
}
