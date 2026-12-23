import { describe, expect, test } from 'vitest'
import { planRetry } from '@/lib/jobs/retry'
import type { ClipEntry, JobState } from '@/lib/jobs/runner'

const pic = (n: number) => ({ path: `p/${n}.jpg`, mime: 'image/jpeg' })
const done = (n: number): ClipEntry => ({ key: `k${n}`, status: 'done', path: `c/${n}.mp4`, usd: 1.3 })
const pending = (n: number): ClipEntry => ({ key: `k${n}`, status: 'pending' })
const state = (clips?: ClipEntry[]): JobState => ({ scripts: {}, pictures: [pic(1), pic(2), pic(3)], pictureApproved: [true, true, true], clips })

describe('planRetry', () => {
  test('out of credit: goes on from the clips, keeping pictures, approvals and every paid clip', () => {
    const before = state([done(1), done(2), pending(3)])
    const next = planRetry({ state: before, error: 'Your credit balance is too low' }, ['en', 'es'])
    expect(next).toEqual({ step: 'clips', status: 'queued', state: before })
  })

  test('a failed clip is tried again with a new key, a clip still being made is left alone', () => {
    const started: ClipEntry = { key: 'k2', status: 'started', requestId: 'r2', usd: 1.3 }
    const next = planRetry({ state: state([done(1), started, { key: 'k3', status: 'failed', error: 'x' }]), error: 'x' }, ['en'])
    expect(next.state.clips![0]).toEqual(done(1))
    expect(next.state.clips![1]).toEqual(started)
    expect(next.state.clips![2].status).toBe('pending')
    expect(next.state.clips![2].key).not.toBe('k3')
  })

  test('rejected by the content check: waits for the client to change the pictures that have no clip', () => {
    const next = planRetry({ state: state([done(1), done(2), pending(3)]), error: 'Higgsfield moderation rejected this clip' }, ['en', 'es'])
    expect(next.step).toBe('clips')
    expect(next.status).toBe('review')
    expect(next.state.pictureApproved).toEqual([true, true, false])
    expect(next.state.clips![0]).toEqual(done(1))
  })

  test('all clips stored: only the video is put together again', () => {
    const next = planRetry({ state: state([done(1), done(2), done(3)]), error: 'x' }, ['es'])
    expect(next).toMatchObject({ step: 'render', status: 'queued', state: { renderOnly: ['es'] } })
  })

  test('failed before there were pictures: starts over, keeping the approved scripts', () => {
    const next = planRetry({ state: { scripts: {} }, error: 'x' }, ['en'])
    expect(next).toEqual({ step: 'picture', status: 'queued', state: { scripts: {} } })
  })
})
