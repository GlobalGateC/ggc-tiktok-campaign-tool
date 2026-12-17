import { spawn } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'

/** Turns any picture into a vertical 720x1280 JPEG: scaled to fill, cropped from the middle. */
export function toVerticalJpeg(input: Uint8Array): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const ff = spawn(ffmpegStatic as string, [
      '-hide_banner', '-loglevel', 'error', '-i', 'pipe:0',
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
