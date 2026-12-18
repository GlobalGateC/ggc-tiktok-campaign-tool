import { spawn } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { narrationTempo, wavDurationSec } from './wav'

/** One spoken line: the WAV file, when the scene starts, and how long the scene lasts. */
export type NarrationInput = { file: string; startSec: number; windowSec: number }

export type JoinResult = { subtitlesBurned: boolean; /** The voice-over is in the video. */ audioMixed: boolean }

export type JoinArgs = {
  clipFiles: string[]
  srtFile?: string
  /** The voice-over. When given, the clips' own sound (ambience and music) is kept, turned down, under the voice. */
  narration?: NarrationInput[]
  /** Volume of the clips' own sound under the voice, 0 to 1. */
  backgroundVolume?: number
  outFile: string
  ffmpegPath?: string
  /** Folder holding the subtitle font. Needed on Vercel, where the system has no fonts. */
  fontsDir?: string
  /** A 720 px wide picture laid over the bottom of every clip (logo and web address). */
  bannerFile?: string
  /** A picture shown full screen after the last clip, with the voice-over and music finished. */
  endCardFile?: string
  /** How long the end card stays on screen. */
  endCardSec?: number
  /** Background music for the whole video, end card included. It dips while someone speaks and fades out at the end. */
  musicFile?: string
}

/** Seconds the end card stays on screen unless told otherwise. */
export const END_CARD_SECONDS = 4

/** The clips' sound fades out over this long at the end of the last scene, so it does not stop dead at the end card. */
const FADE_OUT_SECONDS = 1.5

/** The music fades out over this long at the very end of the video. */
const MUSIC_FADE_OUT_SECONDS = 1.75

/** The clips' own sound (ambience and the energetic music) under the voice. 0.18 was too quiet to notice. */
export const DEFAULT_BACKGROUND_VOLUME = 0.4

const DEFAULT_FONTS_DIR = path.resolve(process.cwd(), 'assets/fonts')

// Libass sizes are relative to a 288 px tall canvas: 10 is about 44 px on a 1280 px tall video.
// Regular weight, a thin soft outline and a soft shadow instead of a heavy black border, a little letter spacing,
// and MarginV 72 (about 320 px up, the lower third) to stay clear of TikTok's own caption and buttons.
const SUBTITLE_STYLE = 'FontName=Inter,FontSize=10,Bold=0,PrimaryColour=&H00FFFFFF,OutlineColour=&H99000000,BackColour=&HB0000000,BorderStyle=1,Outline=1.2,Shadow=2.5,Spacing=0.3,Alignment=2,MarginV=72'

/** Escapes a value inside an ffmpeg filter argument. */
const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'")

function run(ffmpeg: string, args: string[]): Promise<{ ok: boolean; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-4000)))
    child.on('error', (e) => resolve({ ok: false, stderr: String(e) }))
    child.on('close', (code) => resolve({ ok: code === 0, stderr }))
  })
}

type AudioPlan = { extraInputs: string[]; graph: string; inputCount: number }

/** Reads sound and length of a clip from ffmpeg's own description of it. */
async function probeClip(ffmpeg: string, file: string): Promise<{ hasAudio: boolean; durationSec: number; fps: number }> {
  const { stderr } = await run(ffmpeg, ['-hide_banner', '-i', file])
  const m = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(stderr)
  if (!m) throw new Error(`Could not read the length of ${path.basename(file)}`)
  const fps = /(\d+(?:\.\d+)?) fps/.exec(stderr)
  return { hasAudio: /Audio:/.test(stderr), durationSec: Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]), fps: fps ? Number(fps[1]) : 24 }
}

/**
 * The sound plan: every clip's own sound (or silence when a clip has none) joined and turned down, with each spoken
 * line placed at the start of its scene, sped up a little if it would not fit. Throws if a voice file cannot be read.
 */
async function planAudio(ffmpeg: string, a: JoinArgs): Promise<AudioPlan> {
  const clips = await Promise.all(a.clipFiles.map((f) => probeClip(ffmpeg, f)))
  const n = a.clipFiles.length
  const voices = a.narration!
  const endPad = a.endCardFile ? `,apad=pad_dur=${a.endCardSec ?? END_CARD_SECONDS}` : ''
  const totalSec = clips.reduce((sum, c) => sum + c.durationSec, 0)
  const fadeOut = `,afade=t=out:st=${Math.max(0, totalSec - FADE_OUT_SECONDS).toFixed(3)}:d=${FADE_OUT_SECONDS}`
  const parts: string[] = []
  clips.forEach((c, i) => {
    const d = c.durationSec.toFixed(3)
    parts.push(
      c.hasAudio
        ? `[${i}:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=${d},atrim=duration=${d},asetpts=PTS-STARTPTS[ca${i}]`
        : `anullsrc=r=44100:cl=stereo:d=${d}[ca${i}]`,
    )
  })
  parts.push(`${clips.map((_, i) => `[ca${i}]`).join('')}concat=n=${n}:v=0:a=1,volume=${a.backgroundVolume ?? DEFAULT_BACKGROUND_VOLUME}${fadeOut}${endPad}[bg]`)
  voices.forEach((v, j) => {
    const tempo = narrationTempo(wavDurationSec(new Uint8Array(readFileSync(v.file))), v.windowSec)
    const delayMs = Math.round(v.startSec * 1000) + 150
    const speed = tempo > 1.001 ? `atempo=${tempo.toFixed(3)},` : ''
    parts.push(`[${n + j}:a]aresample=44100,aformat=channel_layouts=stereo,${speed}adelay=${delayMs}|${delayMs}[vo${j}]`)
  })
  const speech = `[bg]${voices.map((_, j) => `[vo${j}]`).join('')}amix=inputs=${voices.length + 1}:duration=first:normalize=0`
  const extraInputs = voices.flatMap((v) => ['-i', v.file])
  if (!a.musicFile) {
    parts.push(`${speech},alimiter=limit=0.95[aout]`)
    return { extraInputs, graph: parts.join(';'), inputCount: n + voices.length }
  }
  // Music under everything: lowered while the voice or the clips' sound is there (tuned by ear), full under the silent end card.
  const videoSec = totalSec + (a.endCardFile ? (a.endCardSec ?? END_CARD_SECONDS) : 0)
  const musicIdx = n + voices.length
  parts.push(`${speech}[sp]`)
  parts.push(`[sp]asplit[sp1][sp2]`)
  parts.push(
    `[${musicIdx}:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=${videoSec.toFixed(3)},atrim=duration=${videoSec.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `afade=t=out:st=${Math.max(0, videoSec - MUSIC_FADE_OUT_SECONDS).toFixed(3)}:d=${MUSIC_FADE_OUT_SECONDS}[mus]`,
  )
  parts.push(`[mus][sp1]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=400:makeup=1[duck]`)
  parts.push(`[sp2][duck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`)
  return { extraInputs: [...extraInputs, '-i', a.musicFile], graph: parts.join(';'), inputCount: musicIdx + 1 }
}

function buildArgs(a: JoinArgs, withSubtitles: boolean, audio?: AudioPlan, fps = 24): string[] {
  const n = a.clipFiles.length
  const inputs = a.clipFiles.flatMap((f) => ['-i', f])
  let next = audio ? audio.inputCount : n
  const extra: string[] = []
  let bannerIdx = -1
  let endIdx = -1
  if (a.bannerFile) {
    bannerIdx = next++
    extra.push('-i', a.bannerFile)
  }
  if (a.endCardFile) {
    endIdx = next++
    extra.push('-loop', '1', '-framerate', String(fps), '-t', String(a.endCardSec ?? END_CARD_SECONDS), '-i', a.endCardFile)
  }
  // Clips, then the banner over them, then the subtitles above the banner, then the end card.
  const steps: string[] = [`${a.clipFiles.map((_, i) => `[${i}:v]`).join('')}concat=n=${n}:v=1:a=0[v0]`]
  let last = 'v0'
  if (bannerIdx >= 0) {
    // Shrink the banner to the video's width (keeping its shape), so a wider file is not cut off at the right.
    steps.push(`[${bannerIdx}:v]scale=720:-2[bn]`)
    steps.push(`[${last}][bn]overlay=0:H-h[v1]`)
    last = 'v1'
  }
  if (withSubtitles) {
    steps.push(`[${last}]subtitles=filename='${esc(a.srtFile!)}':fontsdir='${esc(a.fontsDir ?? DEFAULT_FONTS_DIR)}':force_style='${SUBTITLE_STYLE}'[v2]`)
    last = 'v2'
  }
  if (endIdx >= 0) {
    steps.push(`[${endIdx}:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,fps=${fps},format=yuv420p[end]`)
    steps.push(`[${last}]setsar=1,format=yuv420p[main];[main][end]concat=n=2:v=1:a=0[out]`)
  } else {
    steps.push(`[${last}]null[out]`)
  }
  const video = steps.join(';')
  return [
    '-hide_banner', '-loglevel', 'error', '-y', ...inputs, ...(audio?.extraInputs ?? []), ...extra,
    '-filter_complex', audio ? `${video};${audio.graph}` : video,
    '-map', '[out]', ...(audio ? ['-map', '[aout]', '-c:a', 'aac', '-b:a', '128k'] : ['-an']),
    '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    a.outFile,
  ]
}

/**
 * Joins clips (same size and frame rate) into one video. With an SRT the subtitles are burned in. With a voice-over
 * the clips' own sound is kept quietly underneath it; without one the video has no sound track.
 * If the subtitle step fails the video is still produced without them (`subtitlesBurned: false`),
 * and the caller can offer the .srt as a separate file.
 */
export async function joinClips(a: JoinArgs): Promise<JoinResult> {
  if (a.clipFiles.length === 0) throw new Error('No clips to join')
  const ffmpeg = a.ffmpegPath ?? (ffmpegStatic as string | null)
  if (!ffmpeg) throw new Error('ffmpeg binary not found')

  const fps = (await probeClip(ffmpeg, a.clipFiles[0]).catch(() => null))?.fps ?? 24

  // With a voice-over: subtitles and sound together first, then sound alone.
  // If the music cannot be mixed in (a damaged file), the same video is tried again without it, so the voice is never lost.
  if (a.narration && a.narration.length > 0) {
    for (const attempt of a.musicFile ? [a, { ...a, musicFile: undefined }] : [a]) {
      const audio = await planAudio(ffmpeg, attempt).catch(() => null)
      if (!audio) continue
      if (attempt.srtFile) {
        const both = await run(ffmpeg, buildArgs(attempt, true, audio, fps))
        if (both.ok) return { subtitlesBurned: true, audioMixed: true }
        rmSync(attempt.outFile, { force: true })
      }
      const soundOnly = await run(ffmpeg, buildArgs(attempt, false, audio, fps))
      if (soundOnly.ok) return { subtitlesBurned: false, audioMixed: true }
      rmSync(attempt.outFile, { force: true })
    }
  }

  if (a.srtFile) {
    const burned = await run(ffmpeg, buildArgs(a, true, undefined, fps))
    if (burned.ok) return { subtitlesBurned: true, audioMixed: false }
    rmSync(a.outFile, { force: true })
  }
  const plain = await run(ffmpeg, buildArgs(a, false, undefined, fps))
  if (!plain.ok) {
    rmSync(a.outFile, { force: true })
    throw new Error(`ffmpeg could not join the clips: ${plain.stderr.trim().split('\n').slice(-3).join(' | ')}`)
  }
  return { subtitlesBurned: false, audioMixed: false }
}
