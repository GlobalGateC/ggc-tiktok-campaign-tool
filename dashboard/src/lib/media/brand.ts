import { existsSync } from 'node:fs'
import path from 'node:path'

/**
 * The branded pieces laid on every video: the bottom banner (always) and the end card (when the file is in place).
 * The end card is a picture the team makes: `assets/endtag.png` or `assets/endtag.jpg`, 1080 x 1920.
 */
export function brandFiles(assetsDir = path.resolve(process.cwd(), 'assets')): { bannerFile?: string; endCardFile?: string } {
  const pick = (...names: string[]) => names.map((n) => path.join(assetsDir, n)).find((f) => existsSync(f))
  return { bannerFile: pick('banner.png'), endCardFile: pick('endtag.png', 'endtag.jpg') }
}
