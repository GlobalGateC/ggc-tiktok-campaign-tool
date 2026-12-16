import { cronAuthorized } from '@/lib/auth/cron'
import { liveRunnerDeps } from '@/lib/jobs/liveDeps'
import { advanceOneJob, type RunResult } from '@/lib/jobs/runner'

// Vercel Cron calls this every minute. One run works for up to 50 seconds, then the next minute's run continues.
export const maxDuration = 300
export const dynamic = 'force-dynamic'

const BUDGET_MS = 50_000
const WAIT_MS = 8_000

export async function GET(request: Request) {
  if (!cronAuthorized(request)) return Response.json({ error: 'Not allowed' }, { status: 401 })

  const deps = liveRunnerDeps()
  const deadline = Date.now() + BUDGET_MS
  const counts: Record<RunResult, number> = { idle: 0, advanced: 0, waiting: 0, failed: 0, blocked: 0 }
  let waits = 0 // jobs take turns, so several waits in a row mean everything in line is waiting on a clip
  while (Date.now() < deadline) {
    const result = await advanceOneJob(deps)
    counts[result] += 1
    if (result === 'idle') break
    waits = result === 'waiting' ? waits + 1 : 0
    if (waits >= 2) await deps.providers.sleep(Math.min(WAIT_MS, Math.max(0, deadline - Date.now())))
  }
  return Response.json(counts)
}
