import { timingSafeEqual } from 'node:crypto'

/** Cron routes accept only `Authorization: Bearer <CRON_SECRET>`. A missing or short secret means nobody gets in. */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.length < 16) return false
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
