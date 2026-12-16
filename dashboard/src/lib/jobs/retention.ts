const DAY_MS = 86_400_000
/** How many days before the deletion the warning appears. */
export const WARN_DAYS = 7

/** The day a finished campaign's files are removed. */
export function deleteDate(endedAt: string, retentionDays: number): Date {
  return new Date(new Date(endedAt).getTime() + retentionDays * DAY_MS)
}

/**
 * Which finished campaigns have files to delete now, and which are close enough to warn about.
 * A campaign that has not ended is never listed. Anything unreadable deletes nothing.
 */
export function filesDue(
  campaigns: { id: string; endedAt: string | null }[],
  now: Date,
  retentionDays: number,
): { deleteIds: string[]; warnIds: string[] } {
  const result = { deleteIds: [] as string[], warnIds: [] as string[] }
  if (!Number.isFinite(retentionDays) || retentionDays <= 0) return result
  for (const c of campaigns) {
    if (!c.endedAt) continue
    const due = deleteDate(c.endedAt, retentionDays).getTime()
    if (!Number.isFinite(due)) continue
    if (now.getTime() >= due) result.deleteIds.push(c.id)
    else if (now.getTime() >= due - WARN_DAYS * DAY_MS) result.warnIds.push(c.id)
  }
  return result
}
