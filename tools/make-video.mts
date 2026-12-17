/**
 * Makes the videos for one topic, in each language, from the command line.
 * Thin wrapper: all the logic lives in dashboard/src/lib/pipeline/makeVideo.ts.
 *
 *   dashboard/node_modules/.bin/tsx tools/make-video.mts --topic "New US tariff rules" --langs en,es [--clips 6] [--max-usd 12] [--avatar path/to/avatar.jpg] [--dry]
 *
 * --dry uses fake providers: nothing is paid and no key is needed.
 * Output goes to temp/outputs/<topic-slug>/ (pictures, clips, videos, subtitles, scripts.json, cost.json).
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { stubProviders } from '../dashboard/src/lib/ai/stub'
import type { Language, Objective } from '../dashboard/src/lib/ai/types'
import { runPipeline } from '../dashboard/src/lib/pipeline/makeVideo'
import { liveProviders } from '../dashboard/src/lib/pipeline/providers'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envFile = path.join(root, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)

const { values } = parseArgs({
  options: {
    topic: { type: 'string' },
    angle: { type: 'string', default: 'What the audience needs to know this week' },
    'why-now': { type: 'string', default: 'It affects their business now' },
    langs: { type: 'string', default: 'en,es' },
    clips: { type: 'string', default: '6' },
    'max-usd': { type: 'string', default: '12' },
    out: { type: 'string' },
    avatar: { type: 'string' },
    dry: { type: 'boolean', default: false },
    'campaign-type': { type: 'string', default: 'trade news' },
    countries: { type: 'string', default: 'United States' },
    objective: { type: 'string', default: 'leads' },
    audience: { type: 'string', default: 'small importers and exporters' },
    'brand-guide': { type: 'string', default: 'Friendly, expert tone. Never promise savings or results.' },
  },
})

if (!values.topic) {
  console.error('Missing --topic "<title>"')
  process.exit(2)
}

const languages = values.langs!.split(',').map((l) => l.trim()) as Language[]
if (languages.some((l) => l !== 'en' && l !== 'es')) {
  console.error('--langs accepts only en and es')
  process.exit(2)
}
const avatar = values.avatar
  ? {
      bytes: new Uint8Array(readFileSync(path.resolve(values.avatar))),
      mimeType: /\.png$/i.test(values.avatar) ? 'image/png' : 'image/jpeg',
    }
  : undefined
const slug = values.out ?? values.topic.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const outDir = path.join(root, 'temp', 'outputs', slug)
const maxUsd = Number(values['max-usd'])

console.log(`${values.dry ? 'DRY RUN (nothing is paid)' : 'LIVE RUN'}: "${values.topic}" in ${languages.join(', ')}, spending cap USD ${maxUsd}`)

const result = await runPipeline(
  {
    topic: { title: values.topic, angle: values.angle!, whyNow: values['why-now']! },
    input: {
      campaignType: values['campaign-type']!,
      countries: values.countries!.split(',').map((c) => c.trim()),
      objective: values.objective as Objective,
      audience: values.audience!,
      languages,
      brandGuide: values['brand-guide']!,
    },
    languages,
    clipCount: Number(values.clips),
    maxUsd,
    outDir,
    fontsDir: path.join(root, 'dashboard', 'assets', 'fonts'),
    avatar,
  },
  values.dry ? stubProviders() : liveProviders(),
  (message) => console.log(`  ${message}`),
)

console.log(`\nDone. Total cost: USD ${result.totalUsd.toFixed(2)}`)
for (const c of result.costs) console.log(`  ${c.item}: USD ${c.usd.toFixed(3)}`)
console.log(`Files in ${path.relative(root, outDir)}/`)
