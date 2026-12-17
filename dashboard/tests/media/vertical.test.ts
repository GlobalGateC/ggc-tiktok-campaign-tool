import { describe, expect, test } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'
import { toVerticalJpeg } from '@/lib/media/vertical'

const FF = ffmpegStatic as string
const make = (size: string, fmt: 'mjpeg' | 'png') =>
  new Uint8Array(execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc=s=${size}:d=1`, '-frames:v', '1', '-f', fmt === 'png' ? 'image2pipe' : 'mjpeg', ...(fmt === 'png' ? ['-vcodec', 'png'] : []), '-'], { maxBuffer: 50_000_000 }))
const sizeOf = (bytes: Uint8Array) => {
  const r = spawnSync(FF, ['-hide_banner', '-i', 'pipe:0', '-f', 'null', '-'], { input: bytes })
  return r.stderr.toString().match(/, (\d+)x(\d+)/)?.slice(1, 3).join('x')
}

describe('toVerticalJpeg', () => {
  test('refuses anything that is not really a JPEG or PNG, even text ffmpeg could treat as a playlist', async () => {
    const playlist = new TextEncoder().encode('ffconcat version 1.0\nfile /etc/hosts\n')
    await expect(toVerticalJpeg(playlist)).rejects.toThrow(/could not read that picture/i)
    await expect(toVerticalJpeg(new TextEncoder().encode('GIF89a....'))).rejects.toThrow(/could not read that picture/i)
  })

  test('a wide photo becomes a 720x1280 JPEG, cropped from the middle', async () => {
    const out = await toVerticalJpeg(make('1600x900', 'mjpeg'))
    expect(out[0]).toBe(0xff); expect(out[1]).toBe(0xd8)
    expect(sizeOf(out)).toBe('720x1280')
  })
  test('a PNG and a tall photo also end up 720x1280', async () => {
    expect(sizeOf(await toVerticalJpeg(make('1080x1920', 'png')))).toBe('720x1280')
    expect(sizeOf(await toVerticalJpeg(make('500x2000', 'mjpeg')))).toBe('720x1280')
  })
  test('a file that is not a picture is refused in plain words', async () => {
    await expect(toVerticalJpeg(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(/could not read that picture/i)
  })
})
