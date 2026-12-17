import { spawn } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'

const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
const isPng = (b: Uint8Array) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47

/** Turns any picture into a vertical 720x1280 JPEG: scaled to fill, cropped from the middle. */
export function toVerticalJpeg(input: Uint8Array): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    // Only real JPEG or PNG bytes go to ffmpeg, and it may read nothing but the pipe (no files, no network).
    if (!isJpeg(input) && !isPng(input)) return reject(new Error('Could not read that picture. Try a JPG or PNG.'))
    const ff = spawn(ffmpegStatic as string, [
      '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'pipe', '-f', 'image2pipe', '-i', 'pipe:0',
      '-vf', 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280',
      '-frames:v', '1', '-q:v', '2', '-f', 'mjpeg', 'pipe:1',
    ])
    const out: Buffer[] = []
    ff.stdout.on('data', (d: Buffer) => out.push(d))
    ff.stderr.resume()
    ff.on('error', () => reject(new Error('Could not read that picture. Try a JPG or PNG.')))
    ff.on('close', (code) => {
      const bytes = Buffer.concat(out)
      if (code !== 0 || bytes.length === 0) reject(new Error('Could not read that picture. Try a JPG or PNG.'))
      else resolve(new Uint8Array(bytes))
    })
    ff.stdin.on('error', () => {})
    ff.stdin.end(Buffer.from(input))
  })
}
