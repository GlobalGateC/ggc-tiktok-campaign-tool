import { describe, expect, test } from 'vitest'
import { afterEdit, canDownload, type VideoStatus } from '@/lib/videos/access'

const ALL: VideoStatus[] = ['working', 'waiting', 'approved', 'rejected', 'failed']

describe('canDownload', () => {
  test('only an approved video can be downloaded, by an admin or an approver', () => {
    for (const status of ALL) {
      const expected = status === 'approved'
      expect(canDownload({ status }, { role: 'admin' }), `admin ${status}`).toBe(expected)
      expect(canDownload({ status }, { role: 'approver' }), `approver ${status}`).toBe(expected)
    }
  })

  test('nobody signed in can download anything, even an approved video', () => {
    expect(canDownload({ status: 'approved' }, null)).toBe(false)
  })

  test('an unknown role cannot download', () => {
    expect(canDownload({ status: 'approved' }, { role: 'visitor' as never })).toBe(false)
  })
})

describe('afterEdit', () => {
  test('editing an approved or rejected video sends it back to waiting for a new decision', () => {
    expect(afterEdit({ status: 'approved' })).toBe('waiting')
    expect(afterEdit({ status: 'rejected' })).toBe('waiting')
  })

  test('editing a video that is not decided yet changes nothing', () => {
    expect(afterEdit({ status: 'waiting' })).toBe('waiting')
    expect(afterEdit({ status: 'working' })).toBe('working')
    expect(afterEdit({ status: 'failed' })).toBe('failed')
  })
})

describe('decide', () => {
  test('a waiting or rejected video can be approved; a waiting or approved video can be rejected', async () => {
    const { decide } = await import('@/lib/videos/access')
    expect(decide({ status: 'waiting' }, 'approve')).toBe('approved')
    expect(decide({ status: 'rejected' }, 'approve')).toBe('approved')
    expect(decide({ status: 'waiting' }, 'reject')).toBe('rejected')
    expect(decide({ status: 'approved' }, 'reject')).toBe('rejected')
  })

  test('a video that is still being made, or failed, cannot be decided', async () => {
    const { decide } = await import('@/lib/videos/access')
    for (const status of ['working', 'failed'] as const) {
      expect(decide({ status }, 'approve')).toBeNull()
      expect(decide({ status }, 'reject')).toBeNull()
    }
  })

  test('only a made video can have its caption edited', async () => {
    const { canEditCaption } = await import('@/lib/videos/access')
    expect(['working', 'failed'].map((status) => canEditCaption({ status: status as VideoStatus }))).toEqual([false, false])
    expect(['waiting', 'approved', 'rejected'].every((status) => canEditCaption({ status: status as VideoStatus }))).toBe(true)
  })
})

describe('a script that is still waiting for approval', () => {
  const draft = { status: 'script' as VideoStatus }
  test('cannot be downloaded, approved, rejected or have its caption edited as a finished video', async () => {
    const { decide, canEditCaption } = await import('@/lib/videos/access')
    expect(canDownload(draft, { role: 'admin' })).toBe(false)
    expect(decide(draft, 'approve')).toBeNull()
    expect(decide(draft, 'reject')).toBeNull()
    expect(canEditCaption(draft)).toBe(false)
  })
})
