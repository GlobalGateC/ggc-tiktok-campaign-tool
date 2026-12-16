import { describe, expect, test } from 'vitest'
import { runCleanup, type CleanupDeps } from '@/lib/jobs/cleanup'

const NOW = new Date('2027-02-01T12:00:00Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()

function setup(over: Partial<CleanupDeps> = {}) {
  const log = { deleted: [] as string[], cleared: [] as string[] }
  const deps: CleanupDeps = {
    now: () => NOW,
    retentionDays: async () => 30,
    endedCampaigns: async () => [
      { id: 'old', endedAt: daysAgo(40) },
      { id: 'soon', endedAt: daysAgo(26) },
    ],
    pathsFor: async (id) => [`campaigns/${id}/a.mp4`, `jobs/${id}/clip-1.mp4`],
    deleteFiles: async (paths) => void log.deleted.push(...paths),
    clearReferences: async (id) => void log.cleared.push(id),
    ...over,
  }
  return { deps, log }
}

describe('runCleanup', () => {
  test('deletes the files of a campaign past its retention and clears the file links, nothing else', async () => {
    const { deps, log } = setup()
    const r = await runCleanup(deps)
    expect(log.deleted).toEqual(['campaigns/old/a.mp4', 'jobs/old/clip-1.mp4'])
    expect(log.cleared).toEqual(['old'])
    expect(r).toEqual({ campaigns: 1, files: 2, failed: 0 })
  })

  test('if the file deletion fails the links are kept, so the next run tries again', async () => {
    const { deps, log } = setup({ deleteFiles: async () => { throw new Error('storage down') } })
    const r = await runCleanup(deps)
    expect(log.cleared).toEqual([])
    expect(r).toEqual({ campaigns: 0, files: 0, failed: 1 })
  })

  test('one failing campaign does not stop the next', async () => {
    const { deps, log } = setup({
      endedCampaigns: async () => [{ id: 'bad', endedAt: daysAgo(40) }, { id: 'good', endedAt: daysAgo(40) }],
      deleteFiles: async (paths) => {
        if (paths[0].includes('bad')) throw new Error('nope')
        log.deleted.push(...paths)
      },
    })
    const r = await runCleanup(deps)
    expect(log.cleared).toEqual(['good'])
    expect(r.failed).toBe(1)
  })
})
