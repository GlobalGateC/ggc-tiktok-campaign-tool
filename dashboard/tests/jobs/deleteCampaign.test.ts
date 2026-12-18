import { describe, expect, it } from 'vitest'
import { runDeleteCampaign, type DeleteDeps } from '../../src/lib/jobs/deleteCampaign'

function fakeDeps(over: Partial<DeleteDeps> = {}) {
  const calls: string[] = []
  const deps: DeleteDeps = {
    campaignName: async () => 'GGC Test-5',
    activeJobCount: async () => 0,
    pathsFor: async () => ['a.mp4', 'b.srt'],
    deleteFiles: async () => void calls.push('deleteFiles'),
    deleteRow: async () => void calls.push('deleteRow'),
    ...over,
  }
  return { deps, calls }
}

describe('runDeleteCampaign', () => {
  it('deletes files then the row, in that order', async () => {
    const { deps, calls } = fakeDeps()
    expect(await runDeleteCampaign(deps, 'c1', 'GGC Test-5')).toEqual({ ok: true, files: 2 })
    expect(calls).toEqual(['deleteFiles', 'deleteRow'])
  })

  it('refuses a name that is not exactly the same', async () => {
    for (const typed of ['ggc test-5', 'GGC Test-5 ', '']) {
      const { deps, calls } = fakeDeps()
      const r = await runDeleteCampaign(deps, 'c1', typed)
      expect(r.ok).toBe(false)
      expect(calls).toEqual([])
    }
  })

  it('refuses while a video is being made', async () => {
    const { deps, calls } = fakeDeps({ activeJobCount: async () => 1 })
    expect(await runDeleteCampaign(deps, 'c1', 'GGC Test-5')).toEqual({ ok: false, error: 'A video is being made. Try again when it finishes.' })
    expect(calls).toEqual([])
  })

  it('keeps the campaign when file removal fails', async () => {
    const { deps, calls } = fakeDeps({ deleteFiles: async () => { throw new Error('storage down') } })
    expect(await runDeleteCampaign(deps, 'c1', 'GGC Test-5')).toEqual({ ok: false, error: 'Could not delete the files. The campaign was kept. Try again.' })
    expect(calls).not.toContain('deleteRow')
  })

  it('says not found for a campaign that is already gone', async () => {
    const { deps } = fakeDeps({ campaignName: async () => null })
    expect(await runDeleteCampaign(deps, 'c1', 'GGC Test-5')).toEqual({ ok: false, error: 'Campaign not found.' })
  })

  it('works with no files', async () => {
    const { deps, calls } = fakeDeps({ pathsFor: async () => [] })
    expect(await runDeleteCampaign(deps, 'c1', 'GGC Test-5')).toEqual({ ok: true, files: 0 })
    expect(calls.filter((c) => c === 'deleteRow')).toHaveLength(1)
  })

  it('reports a row failure', async () => {
    const { deps } = fakeDeps({ deleteRow: async () => { throw new Error('db') } })
    expect(await runDeleteCampaign(deps, 'c1', 'GGC Test-5')).toEqual({ ok: false, error: 'Could not delete the campaign. Try again.' })
  })
})
