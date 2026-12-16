import { cronAuthorized } from '@/lib/auth/cron'
import { runCleanup } from '@/lib/jobs/cleanup'
import { liveCleanupDeps } from '@/lib/jobs/liveCleanup'

export const maxDuration = 120
export const dynamic = 'force-dynamic'

// Vercel Cron calls this once a day. It removes the files of campaigns that ended more than `retention_days` ago.
export async function GET(request: Request) {
  if (!cronAuthorized(request)) return Response.json({ error: 'Not allowed' }, { status: 401 })
  return Response.json(await runCleanup(liveCleanupDeps()))
}
