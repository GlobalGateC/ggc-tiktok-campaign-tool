/**
 * Makes the bottom banner (logo + web address) that is laid over every video.
 * Usage: dashboard/node_modules/.bin/tsx tools/make-banner.mts
 * Writes dashboard/assets/banner.png (720 px wide, the width of the videos).
 */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const dash = path.resolve(import.meta.dirname, '../dashboard')
const sharp = createRequire(path.join(dash, 'package.json'))('sharp') as typeof import('sharp')

const W = 720
const H = 96
const logo = await sharp(path.join(dash, 'public/GlobalGate_logo_horizontal_color.svg'), { density: 200 })
  .resize({ height: 58 })
  .png()
  .toBuffer()
const logoW = (await sharp(logo).metadata()).width!
const url = await sharp({
  text: { text: '<span foreground="#1A2B4A">globalgateconsulting.com</span>', font: 'Inter 15', fontfile: path.join(dash, 'assets/fonts/Inter.ttf'), rgba: true, dpi: 144 },
}).png().toBuffer()
const urlMeta = await sharp(url).metadata()

const bar = sharp({ create: { width: W, height: H, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0.94 } } })
const out = await bar
  .composite([
    { input: logo, left: 36, top: Math.round((H - 58) / 2) },
    { input: url, left: W - 36 - urlMeta.width!, top: Math.round((H - urlMeta.height!) / 2) },
  ])
  .png()
  .toBuffer()
writeFileSync(path.join(dash, 'assets/banner.png'), out)
console.log(`banner.png ${W}x${H}, logo ${logoW}px wide, address ${urlMeta.width}px wide`)
