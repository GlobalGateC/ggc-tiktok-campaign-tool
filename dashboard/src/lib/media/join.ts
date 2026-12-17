import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import path from 'node:path'
import ffmpegStatic from 'ffmpeg-static'

export type JoinArgs = {
  clipFiles: string[]
  srtFile?: string
  outFile: string
  ffmpegPath?: string
  /** Folder holding the subtitle font. Needed on Vercel, where the system has no fonts. */
  fontsDir?: string
}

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

function buildArgs(a: JoinArgs, withSubtitles: boolean): string[] {
  const n = a.clipFiles.length
  const inputs = a.clipFiles.flatMap((f) => ['-i', f])
  const concat = `${a.clipFiles.map((_, i) => `[${i}:v]`).join('')}concat=n=${n}:v=1:a=0`
  const graph = withSubtitles
    ? `${concat}[v];[v]subtitles=filename='${esc(a.srtFile!)}':fontsdir='${esc(a.fontsDir ?? DEFAULT_FONTS_DIR)}':force_style='${SUBTITLE_STYLE}'[out]`
    : `${concat}[out]`
  return [
    '-hide_banner', '-loglevel', 'error', '-y', ...inputs,
    '-filter_complex', graph, '-map', '[out]', '-an',
    '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    a.outFile,
  ]
}

/**
 * Joins clips (no audio, same size and frame rate) into one video. With an SRT the subtitles are burned in.
 * If the subtitle step fails the video is still produced without them (`subtitlesBurned: false`),
 * and the caller can offer the .srt as a separate file.
 */
export async function joinClips(a: JoinArgs): Promise<{ subtitlesBurned: boolean }> {
  if (a.clipFiles.length === 0) throw new Error('No clips to join')
  const ffmpeg = a.ffmpegPath ?? (ffmpegStatic as string | null)
  if (!ffmpeg) throw new Error('ffmpeg binary not found')

  if (a.srtFile) {
    const burned = await run(ffmpeg, buildArgs(a, true))
    if (burned.ok) return { subtitlesBurned: true }
    rmSync(a.outFile, { force: true })
  }
  const plain = await run(ffmpeg, buildArgs(a, false))
  if (!plain.ok) {
    rmSync(a.outFile, { force: true })
    throw new Error(`ffmpeg could not join the clips: ${plain.stderr.trim().split('\n').slice(-3).join(' | ')}`)
  }
  return { subtitlesBurned: false }
}
