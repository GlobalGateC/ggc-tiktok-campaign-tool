import { describe, expect, test } from 'vitest'
import { nextJobState, type Job } from '@/lib/jobs/state'

const job = (over: Partial<Job> = {}): Job => ({ step: 'picture', status: 'queued', attempts: 0, ...over })

describe('nextJobState', () => {
  test('start moves a queued job to running on the same step', () => {
    expect(nextJobState(job(), 'start')).toEqual({ step: 'picture', status: 'running', attempts: 0 })
  })

  test('starting a job that is already running throws (a double claim is a bug)', () => {
    expect(() => nextJobState(job({ status: 'running' }), 'start')).toThrow(/already running/i)
  })

  test('success moves picture to clips, and clips to render, back to queued', () => {
    expect(nextJobState(job({ step: 'picture', status: 'running' }), 'succeed')).toEqual({ step: 'clips', status: 'queued', attempts: 0 })
    expect(nextJobState(job({ step: 'clips', status: 'running' }), 'succeed')).toEqual({ step: 'render', status: 'queued', attempts: 0 })
  })

  test('success on render finishes the job', () => {
    expect(nextJobState(job({ step: 'render', status: 'running' }), 'succeed')).toEqual({ step: 'render', status: 'done', attempts: 0 })
  })

  test('attempts reset when the job moves to the next step', () => {
    expect(nextJobState(job({ step: 'picture', status: 'running', attempts: 2 }), 'succeed').attempts).toBe(0)
  })

  test('the first and second failures queue a retry, the third fails for good (2 retries)', () => {
    const first = nextJobState(job({ status: 'running' }), 'fail')
    expect(first).toEqual({ step: 'picture', status: 'queued', attempts: 1 })
    const second = nextJobState({ ...first, status: 'running' }, 'fail')
    expect(second).toEqual({ step: 'picture', status: 'queued', attempts: 2 })
    const third = nextJobState({ ...second, status: 'running' }, 'fail')
    expect(third).toEqual({ step: 'picture', status: 'failed', attempts: 3 })
  })

  test('a failed job stays failed whatever happens', () => {
    const failed = job({ status: 'failed', attempts: 3 })
    expect(nextJobState(failed, 'start')).toEqual(failed)
    expect(nextJobState(failed, 'succeed')).toEqual(failed)
    expect(nextJobState(failed, 'fail')).toEqual(failed)
  })

  test('a done job stays done whatever happens', () => {
    const done = job({ step: 'render', status: 'done' })
    expect(nextJobState(done, 'start')).toEqual(done)
    expect(nextJobState(done, 'fail')).toEqual(done)
  })
})

describe('a job in review', () => {
  test('is not moved by any event: only the client approving it sets it back to queued', () => {
    const held = { step: 'clips', status: 'review', attempts: 0 } as const
    expect(nextJobState(held, 'start')).toEqual(held)
    expect(nextJobState(held, 'succeed')).toEqual(held)
    expect(nextJobState(held, 'fail')).toEqual(held)
  })
})
