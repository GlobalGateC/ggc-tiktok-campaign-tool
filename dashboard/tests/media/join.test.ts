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

describe('joinClips with a voice-over', () => {
  const clipWithSound = (n: number) => path.join(DIR, `clip-sound-${n}.mp4`)
  const voice = (n: number, seconds: number) => path.join(DIR, `voice-${n}.wav`)
  const hasAudio = (file: string) => /Audio:/.test(spawnSync(FF, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr)

  beforeAll(() => {
    for (const n of [1, 2, 3]) {
      execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=720x1280:rate=24:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', clipWithSound(n)])
      execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${440 + n * 100}:duration=1.5`, '-ar', '24000', '-ac', '1', voice(n, 1.5)])
    }
  }, 60_000)

  const narration = () => [1, 2, 3].map((n) => ({ file: voice(n, 1.5), startSec: (n - 1) * 2, windowSec: 2 }))

  test('clips with their own sound plus a voice-over give a video with an audio track and the same length', async () => {
    const out = path.join(DIR, 'with-voice.mp4')
    const r = await joinClips({ clipFiles: [1, 2, 3].map(clipWithSound), narration: narration(), outFile: out })
    expect(r.audioMixed).toBe(true)
    expect(hasAudio(out)).toBe(true)
    expect(durationOf(out)).toBeGreaterThan(5.8)
    expect(durationOf(out)).toBeLessThan(6.4)
  }, 90_000)

  test('clips with no sound at all still get the voice-over', async () => {
    const out = path.join(DIR, 'voice-on-silent-clips.mp4')
    const r = await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], narration: narration(), outFile: out })
    expect(r.audioMixed).toBe(true)
    expect(hasAudio(out)).toBe(true)
    expect(durationOf(out)).toBeGreaterThan(5.8)
  }, 90_000)

  test('the voice-over and the burned-in subtitles work together', async () => {
    const out = path.join(DIR, 'voice-and-subs.mp4')
    const r = await joinClips({ clipFiles: [1, 2, 3].map(clipWithSound), narration: narration(), srtFile: path.join(DIR, 'subs.srt'), outFile: out })
    expect(r.subtitlesBurned).toBe(true)
    expect(r.audioMixed).toBe(true)
    expect(hasAudio(out)).toBe(true)
  }, 90_000)

  test('without a voice-over and without clip sound there is no audio track, as before', async () => {
    const out = path.join(DIR, 'no-audio.mp4')
    const r = await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], outFile: out })
    expect(r.audioMixed).toBe(false)
    expect(hasAudio(out)).toBe(false)
  }, 60_000)

  test('if the voice file is missing the video is still produced, without the voice', async () => {
    const out = path.join(DIR, 'missing-voice.mp4')
    const r = await joinClips({ clipFiles: [1, 2, 3].map(clipWithSound), narration: [{ file: path.join(DIR, 'nope.wav'), startSec: 0, windowSec: 2 }], outFile: out })
    expect(r.audioMixed).toBe(false)
    expect(existsSync(out)).toBe(true)
  }, 90_000)
})

describe('joinClips with the banner and the end card', () => {
  const banner = path.resolve(__dirname, '../../assets/banner.png')
  const endCard = path.join(DIR, 'endtag.png')
  const clipWithSound = (n: number) => path.join(DIR, `clip-sound-${n}.mp4`)
  const narration = () => [1, 2, 3].map((n) => ({ file: path.join(DIR, `voice-${n}.wav`), startSec: (n - 1) * 2, windowSec: 2 }))

  beforeAll(() => {
    // A 1080 x 1920 red card, the size the team is asked to make.
    execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=1080x1920', '-frames:v', '1', endCard])
  })

  test('the banner changes the bottom of the picture and keeps the length', async () => {
    const plain = path.join(DIR, 'nobanner.mp4')
    const withBanner = path.join(DIR, 'banner.mp4')
    await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], outFile: plain })
    await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], bannerFile: banner, outFile: withBanner })
    expect(frameHash(withBanner, 1)).not.toBe(frameHash(plain, 1))
    expect(Math.abs(durationOf(withBanner) - durationOf(plain))).toBeLessThan(0.2)
  }, 90_000)

  test('a banner wider than the video is shrunk to fit, so its right side is not cut off', async () => {
    // 1080 wide: left half red, right half blue. Unscaled, the 720 video would show red only.
    const wide = path.join(DIR, 'wide-banner.png')
    execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=540x96', '-f', 'lavfi', '-i', 'color=c=blue:s=540x96', '-filter_complex', '[0][1]hstack', '-frames:v', '1', wide])
    const out = path.join(DIR, 'wide-banner.mp4')
    await joinClips({ clipFiles: [clip(1), clip(2), clip(3)], bannerFile: wide, outFile: out })
    // x=450 is blue only if the banner was shrunk (blue starts at 360 when scaled, 540 when not); y=1240 is inside the strip either way.
    const raw = execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-ss', '1', '-i', out, '-frames:v', '1', '-vf', 'crop=2:2:450:1240', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    expect(raw[2]).toBeGreaterThan(200) // blue
    expect(raw[0]).toBeLessThan(80)
  }, 90_000)

  test('the end card stays on screen 4 seconds by default', async () => {
    const out = path.join(DIR, 'endcard-default.mp4')
    await joinClips({ clipFiles: [1, 2, 3].map(clipWithSound), narration: narration(), bannerFile: banner, endCardFile: endCard, outFile: out })
    expect(durationOf(out)).toBeGreaterThan(9.8)
    expect(durationOf(out)).toBeLessThan(10.3)
  }, 120_000)

  test('the clips\' sound fades out at the end of the last scene instead of stopping dead', async () => {
    const out = path.join(DIR, 'fade.mp4')
    await joinClips({ clipFiles: [1, 2, 3].map(clipWithSound), narration: narration(), bannerFile: banner, endCardFile: endCard, outFile: out })
    const meanDb = (from: number, len: number) => {
      const r = spawnSync(FF, ['-hide_banner', '-ss', String(from), '-t', String(len), '-i', out, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
      return Number(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1] ?? -100)
    }
    // 1.7 to 1.9 s: only the clips' sound (between two voice lines). 5.8 to 5.98 s: the end of the last scene.
    expect(meanDb(5.8, 0.18)).toBeLessThan(meanDb(1.7, 0.2) - 10)
  }, 120_000)

  test('the end card is added after the last clip, with sound, banner and subtitles', async () => {
    const out = path.join(DIR, 'endcard.mp4')
    const r = await joinClips({
      clipFiles: [1, 2, 3].map(clipWithSound), narration: narration(), srtFile: path.join(DIR, 'subs.srt'),
      bannerFile: banner, endCardFile: endCard, endCardSec: 3, outFile: out,
    })
    expect(r).toEqual({ subtitlesBurned: true, audioMixed: true })
    expect(durationOf(out)).toBeGreaterThan(8.8)
    expect(durationOf(out)).toBeLessThan(9.3)
    // The last second is the card alone: no banner strip over it, so a frame there is the plain card colour.
    const raw = execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-ss', '8.5', '-i', out, '-frames:v', '1', '-vf', 'crop=2:2:360:1250', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    expect(raw[0]).toBeGreaterThan(200) // red
    expect(raw[1]).toBeLessThan(60)
    expect(raw[2]).toBeLessThan(60)
  }, 120_000)
})

describe('joinClips with background music', () => {
  const banner = path.resolve(__dirname, '../../assets/banner.png')
  const endCard = path.join(DIR, 'endtag.png')
  const clipWithSound = (n: number) => path.join(DIR, `clip-sound-${n}.mp4`)
  const music = path.join(DIR, 'music.wav')
  const narration = () => [1, 2, 3].map((n) => ({ file: path.join(DIR, `voice-${n}.wav`), startSec: (n - 1) * 2, windowSec: 2 }))
  const meanDb = (file: string, from: number, len: number) => {
    const r = spawnSync(FF, ['-hide_banner', '-ss', String(from), '-t', String(len), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
    return Number(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1] ?? -100)
  }

  beforeAll(() => {
    // 12 seconds, longer than the 10 second video (6 s of clips + 4 s end card).
    execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=12', '-ar', '44100', '-ac', '2', music])
  })

  test('the music keeps playing under the end card instead of silence', async () => {
    const without = path.join(DIR, 'endcard-nomusic.mp4')
    const withMusic = path.join(DIR, 'endcard-music.mp4')
    const base = { clipFiles: [1, 2, 3].map(clipWithSound), narration: narration(), bannerFile: banner, endCardFile: endCard }
    await joinClips({ ...base, outFile: without })
    await joinClips({ ...base, musicFile: music, outFile: withMusic })
    expect(meanDb(without, 6.3, 1.5)).toBeLessThan(-80)
    expect(meanDb(withMusic, 6.3, 1.5)).toBeGreaterThan(-45)
    expect(durationOf(withMusic)).toBeGreaterThan(9.8)
    expect(durationOf(withMusic)).toBeLessThan(10.3)
  }, 120_000)

  test('the music fades out at the very end', async () => {
    const out = path.join(DIR, 'music-fade.mp4')
    await joinClips({ clipFiles: [1, 2, 3].map(clipWithSound), narration: narration(), bannerFile: banner, endCardFile: endCard, musicFile: music, outFile: out })
    expect(meanDb(out, 9.7, 0.3)).toBeLessThan(meanDb(out, 7, 0.3) - 6)
  }, 120_000)

  test('an unreadable music file does not cost the video its voice', async () => {
    const bad = path.join(DIR, 'bad-music.mp3')
    writeFileSync(bad, 'this is not audio')
    const out = path.join(DIR, 'music-bad.mp4')
    const r = await joinClips({ clipFiles: [1, 2, 3].map(clipWithSound), narration: narration(), musicFile: bad, outFile: out })
    expect(r.audioMixed).toBe(true)
    expect(existsSync(out)).toBe(true)
  }, 120_000)
})
