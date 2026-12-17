/**
 * Makes the SAME scene twice from the SAME picture: once with the clip prompt the tool uses today, once with a
 * candidate prompt, so the two clips can be compared side by side. Costs two clips (about $2.65).
 *
 *   dashboard/node_modules/.bin/tsx tools/compare-clip-prompts.mts --picture path/to/picture.jpg \
 *     --visual "What the picture shows" --motion "What moves in the scene" [--index 0] [--max-usd 3.5] [--dry]
 *
 * --dry prints both prompts and uses fake providers: nothing is paid.
 * Output goes to temp/outputs/clip-prompt-test/ (clip-current.mp4, clip-candidate.mp4, prompts.txt).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createRequire } from 'node:module'
import { stubProviders } from '../dashboard/src/lib/ai/stub'
import { SCENE_SECONDS } from '../dashboard/src/lib/pipeline/length'
import { liveProviders } from '../dashboard/src/lib/pipeline/providers'
import { buildClipPrompt } from '../dashboard/src/lib/pipeline/style'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// ffmpeg lives in the dashboard's packages, not next to this tool.
const ffmpegPath = createRequire(path.join(root, 'dashboard', 'package.json'))('ffmpeg-static') as string
const envFile = path.join(root, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)

const { values } = parseArgs({
  options: {
    picture: { type: 'string' },
    visual: { type: 'string' },
    motion: { type: 'string' },
    index: { type: 'string', default: '0' },
    'max-usd': { type: 'string', default: '3.5' },
    dry: { type: 'boolean', default: false },
  },
})
if (!values.picture || !values.visual || !values.motion) {
  console.error('Missing --picture, --visual or --motion')
  process.exit(2)
}

const index = Number(values.index)
const sentence = (t: string) => `${t.trim().replace(/[.!?\s]+$/, '')}.`

/** The candidate: motion first, concrete camera numbers, positive wording, locks that tie the clip to the picture. */
const CAMERAS = [
  '47° lens, eye level, slow dolly-in at 2 km/h, focus stays on the subject with the background softly separated',
  '63° lens, eye level, smooth lateral tracking at 3 km/h that follows the action, subject sharp, background softly separated',
  '47° lens, eye level, slow push-in at 2 km/h, focus eases gently onto the subject',
]
const candidate = (motion: string, i: number) =>
  [
    `${sentence(motion)} The first frame matches the supplied picture exactly.`,
    `One continuous shot, the camera does not cut on its own. ${CAMERAS[i % CAMERAS.length]}.`,
    'Natural daylight as in the picture, steady direction. People move at walking pace with natural faces, hands and skin texture.',
    'Soft room tone and quiet instrumental music, an instrumental-only soundtrack.',
    'Photoreal cinematic commercial look, refined blue and neutral palette.',
    'Faces, objects and colors stay identical to the picture throughout the clip.',
  ].join(' ')

const prompts = { current: buildClipPrompt(values.visual, index), candidate: candidate(values.motion, index) }
const outDir = path.join(root, 'temp', 'outputs', 'clip-prompt-test')
mkdirSync(outDir, { recursive: true })
writeFileSync(path.join(outDir, 'prompts.txt'), `CURRENT (${prompts.current.split(/\s+/).length} words)\n${prompts.current}\n\nCANDIDATE (${prompts.candidate.split(/\s+/).length} words)\n${prompts.candidate}\n`)
console.log(`CURRENT (${prompts.current.split(/\s+/).length} words):\n${prompts.current}\n\nCANDIDATE (${prompts.candidate.split(/\s+/).length} words):\n${prompts.candidate}\n`)

const providers = values.dry ? stubProviders() : liveProviders()
const bytes = new Uint8Array(readFileSync(path.resolve(values.picture)))
const image = { bytes, mimeType: /\.png$/i.test(values.picture) ? 'image/png' : 'image/jpeg' }
const imageUrl = await providers.publicUrl(`pipeline/clip-prompt-test/picture.${image.mimeType === 'image/png' ? 'png' : 'jpg'}`, image)

const base = { imageUrl, generateAudio: true, durationSec: SCENE_SECONDS, resolution: '720p' as const }
const jobs = (['current', 'candidate'] as const).map((name) => ({ name, params: { ...base, prompt: prompts[name], idempotencyKey: crypto.randomUUID() } }))
const estimates = await Promise.all(jobs.map((j) => providers.estimateClip(j.params)))
const total = estimates.reduce((a, b) => a + b, 0)
console.log(`${values.dry ? 'DRY RUN' : 'LIVE RUN'}: two clips, estimated USD ${total.toFixed(2)}, cap USD ${values['max-usd']}`)
if (total > Number(values['max-usd'])) {
  console.error('The estimate is over the cap. Nothing was started.')
  process.exit(1)
}

await Promise.all(
  jobs.map(async (j) => {
    const { requestId } = await providers.startClip(j.params)
    let delay = 2000
    for (const deadline = Date.now() + 15 * 60_000; Date.now() < deadline; ) {
      const status = await providers.getClip(requestId)
      if (status.status === 'done') {
        const file = path.join(outDir, `clip-${j.name}.mp4`)
        writeFileSync(file, await providers.fetchClip(status.videoUrl!))
        const level = spawnSync(ffmpegPath, ['-hide_banner', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'])
        const mean = /mean_volume: (-?[\d.]+) dB/.exec(level.stderr.toString())?.[1]
        console.log(`${j.name}: saved ${path.relative(root, file)} (sound mean ${mean ?? 'no audio'} dB)`)
        return
      }
      if (status.status === 'failed') throw new Error(`${j.name} failed: ${status.error ?? 'no details'}`)
      await providers.sleep(delay)
      delay = Math.min(delay * 1.5, 10_000)
    }
    throw new Error(`${j.name} timed out`)
  }),
)
console.log(`\nDone. Cost: about USD ${total.toFixed(2)}. Compare the two clips in ${path.relative(root, outDir)}/ (play them in QuickTime).`)
