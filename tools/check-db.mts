/**
 * Checks the Supabase database after supabase/migrations/0001_init.sql was run.
 * Uses a test campaign named "test-db-check" and always deletes it at the end. Prints results only, never keys.
 *
 *   dashboard/node_modules/.bin/tsx tools/check-db.mts
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'))

const base = process.env.SUPABASE_URL!.replace(/\/$/, '')
const secret = { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, 'content-type': 'application/json' }
const publishable = { apikey: process.env.SUPABASE_ANON_KEY!, 'content-type': 'application/json' }

let failures = 0
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}
const rest = (p: string, init: RequestInit & { as?: 'secret' | 'publishable' } = {}) =>
  fetch(`${base}/rest/v1/${p}`, { ...init, headers: { ...(init.as === 'publishable' ? publishable : secret), Prefer: 'return=representation', ...(init.headers as object) } })

const TABLES = ['team_members', 'campaigns', 'topics', 'videos', 'jobs', 'settings']
for (const t of TABLES) {
  const r = await rest(`${t}?select=*&limit=1`)
  check(`table ${t} exists`, r.ok, `HTTP ${r.status}`)
}
if (failures > 0) {
  console.log('\nTables are missing. Run supabase/migrations/0001_init.sql in the Supabase SQL editor first.')
  process.exit(1)
}

const settings = (await (await rest('settings?select=key,value')).json()) as { key: string; value: unknown }[]
check('default settings exist (retention_days, campaign_cap_usd)', ['retention_days', 'campaign_cap_usd'].every((k) => settings.some((s) => s.key === k)))

let campaignId: string | undefined
try {
  const c = await rest('campaigns', { method: 'POST', body: JSON.stringify({ name: 'test-db-check', type: 'test', countries: ['US'], budget_usd: 10, objective: 'leads', audience: 'test' }) })
  const [campaign] = (await c.json()) as { id: string }[]
  campaignId = campaign?.id
  check('can create a test campaign with the secret key', Boolean(campaignId), `HTTP ${c.status}`)

  const t = await rest('topics', { method: 'POST', body: JSON.stringify({ campaign_id: campaignId, title: 'test', angle: 'test', why_now: 'test' }) })
  const [topic] = (await t.json()) as { id: string }[]
  const j = await rest('jobs', { method: 'POST', body: JSON.stringify({ topic_id: topic.id }) })
  const [job] = (await j.json()) as { id: string }[]
  check('can create a topic and a job', Boolean(topic?.id && job?.id))

  const anon = await rest('campaigns?select=id', { as: 'publishable' })
  const anonRows = anon.ok ? ((await anon.json()) as unknown[]) : []
  check('the publishable key (signed out) sees no campaigns', anonRows.length === 0, `HTTP ${anon.status}, ${anonRows.length} rows`)

  const anonJobs = await rest('jobs?select=id', { as: 'publishable' })
  const anonJobRows = anonJobs.ok ? ((await anonJobs.json()) as unknown[]) : []
  check('the publishable key (signed out) sees no jobs', anonJobRows.length === 0)

  const claim = () => rest('rpc/claim_next_job', { method: 'POST', body: '{}' })
  const [a, b] = await Promise.all([claim(), claim()])
  const rows = [...((await a.json()) as { id: string }[]), ...((await b.json()) as { id: string }[])]
  const mine = rows.filter((r) => r.id === job.id)
  check('two claims at the same moment return the job exactly once', mine.length === 1, `${mine.length} of 2 calls got it`)

  const publishableClaim = await rest('rpc/claim_next_job', { method: 'POST', body: '{}', as: 'publishable' })
  check('the publishable key cannot claim jobs', !publishableClaim.ok, `HTTP ${publishableClaim.status}`)

  const bad = await rest('videos', { method: 'POST', body: JSON.stringify({ campaign_id: campaignId, topic_id: topic.id, language: 'fr' }) })
  check('a language other than en or es is rejected', !bad.ok, `HTTP ${bad.status}`)
} finally {
  if (campaignId) {
    const del = await rest(`campaigns?id=eq.${campaignId}`, { method: 'DELETE' })
    check('test data deleted', del.ok, `HTTP ${del.status}`)
  }
}

console.log(failures === 0 ? '\nAll database checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
