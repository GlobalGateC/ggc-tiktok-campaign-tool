import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

const MUSIC_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.aac'])

/** A small stable number from text, so the same topic always lands on the same track. */
function hash(text: string): number {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

/**
 * The branded pieces laid on every video: the bottom banner (always), the end card (when the file is in place)
 * and background music (when a track is in `assets/music/`). The end card is a picture the team makes:
 * `assets/endtag.png` or `assets/endtag.jpg`, 1080 x 1920. With several tracks in the music folder, `seed`
 * (the topic) decides which one a video gets; the same seed always gets the same track.
 */
export function brandFiles(
  assetsDir = path.resolve(process.cwd(), 'assets'),
  seed = '',
): { bannerFile?: string; endCardFile?: string; musicFile?: string } {
  const pick = (...names: string[]) => names.map((n) => path.join(assetsDir, n)).find((f) => existsSync(f))
  const musicDir = path.join(assetsDir, 'music')
  const tracks = existsSync(musicDir) ? readdirSync(musicDir).filter((f) => MUSIC_EXTENSIONS.has(path.extname(f).toLowerCase())).sort() : []
  const musicFile = tracks.length > 0 ? path.join(musicDir, tracks[hash(seed) % tracks.length]) : undefined
  return { bannerFile: pick('banner.png'), endCardFile: pick('endtag.png', 'endtag.jpg'), musicFile }
}
