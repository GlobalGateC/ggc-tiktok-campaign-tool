import { filesDue } from './retention'

export type CleanupDeps = {
  now(): Date
  retentionDays(): Promise<number>
  endedCampaigns(): Promise<{ id: string; endedAt: string | null }[]>
  /** Every stored file of the campaign: finished videos, subtitle files, pictures and clips. */
  pathsFor(campaignId: string): Promise<string[]>
  deleteFiles(paths: string[]): Promise<void>
  /** Forgets the file links in the database. Scripts, captions and history stay. */
  clearReferences(campaignId: string): Promise<void>
}

/** Removes the files of campaigns past their retention. Links are cleared only after the files are really gone. */
export async function runCleanup(deps: CleanupDeps): Promise<{ campaigns: number; files: number; failed: number }> {
  const { deleteIds } = filesDue(await deps.endedCampaigns(), deps.now(), await deps.retentionDays())
  const summary = { campaigns: 0, files: 0, failed: 0 }
  for (const id of deleteIds) {
    try {
      const paths = await deps.pathsFor(id)
      await deps.deleteFiles(paths)
      await deps.clearReferences(id)
      summary.campaigns += 1
      summary.files += paths.length
    } catch {
      summary.failed += 1
    }
  }
  return summary
}
