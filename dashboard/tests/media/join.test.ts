import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { beforeAll, describe, expect, test } from 'vitest'
import { joinClips } from '@/lib/media/join'
import { buildSrt } from '@/lib/media/srt'

const FF = ffmpegStatic as string
const DIR = path.resolve(__dirname, '../../../temp/test-media')
const clip = (n: number) => path.join(DIR, `clip-${n}.mp4`)

function durationOf(file: string): number {
  const r = spawnSync(FF, ['-hide_banner', '-i', file], { encoding: 'utf8' })
  const m = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(r.stderr)
  if (!m) throw new Error('no duration')
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

function frameHash(file: string, atSec: number): string {
  const raw = execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-ss', String(atSec), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 50_000_000 })
  return createHash('md5').update(raw).digest('hex')
}

beforeAll(() => {
  rmSync(DIR, { recursive: true, force: true })
  mkdirSync(DIR, { recursive: true })
  for (const n of [1, 2, 3]) {
    execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=720x1280:rate=24:duration=2`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', clip(n)])
  }
  writeFileSync(path.join(DIR, 'subs.srt'), buildSrt([{ narration: '¿Qué cambió, señor Núñez?', startSec: 0, endSec: 6 }]))
}, 60_000)

describe('joinClips', () => {
  test('joins three clips into one file about as long as their sum', async () => {
    const out = path.join(DIR, 'joined.mp4')
    const r = await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], outFile: out })
    expect(r.subtitlesBurned).toBe(false)
    expect(existsSync(out)).toBe(true)
    expect(durationOf(out)).toBeGreaterThan(5.8)
    expect(durationOf(out)).toBeLessThan(6.3)
  }, 60_000)

  test('with an SRT the subtitles are burned in and the picture changes', async () => {
    const plain = path.join(DIR, 'plain.mp4')
    const subbed = path.join(DIR, 'subbed.mp4')
    await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], outFile: plain })
    const r = await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], srtFile: path.join(DIR, 'subs.srt'), outFile: subbed })
    expect(r.subtitlesBurned).toBe(true)
    expect(durationOf(subbed)).toBeGreaterThan(5.8)
    expect(frameHash(subbed, 1)).not.toBe(frameHash(plain, 1))
  }, 90_000)

  test('if the subtitle step fails the joined video is still produced, without subtitles', async () => {
    const out = path.join(DIR, 'fallback.mp4')
    const r = await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], srtFile: path.join(DIR, 'does-not-exist.srt'), outFile: out })
    expect(r.subtitlesBurned).toBe(false)
    expect(existsSync(out)).toBe(true)
  }, 60_000)

  test('a missing clip throws and leaves no output file', async () => {
    const out = path.join(DIR, 'broken.mp4')
    await expect(joinClips({ clipFiles: [clip(1), path.join(DIR, 'nope.mp4')], outFile: out })).rejects.toThrow()
    expect(existsSync(out)).toBe(false)
  }, 60_000)

  test('no clips throws', async () => {
    await expect(joinClips({ clipFiles: [], outFile: path.join(DIR, 'x.mp4') })).rejects.toThrow(/no clips/i)
  })
})
