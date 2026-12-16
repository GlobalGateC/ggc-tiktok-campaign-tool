export type JobStep = 'picture' | 'clips' | 'render'
export type JobStatus = 'queued' | 'running' | 'done' | 'failed'
export type Job = { step: JobStep; status: JobStatus; attempts: number }
export type JobEvent = 'start' | 'succeed' | 'fail'

/** A step may be retried twice automatically: the third failure is final. */
export const MAX_RETRIES = 2

const NEXT_STEP: Record<JobStep, JobStep | null> = { picture: 'clips', clips: 'render', render: null }

/** The whole life of one topic's job: picture, then clips, then render. Failed and done are final. */
export function nextJobState(job: Job, event: JobEvent): Job {
  if (job.status === 'failed' || job.status === 'done') return job

  switch (event) {
    case 'start':
      if (job.status === 'running') throw new Error('Job is already running')
      return { ...job, status: 'running' }
    case 'succeed': {
      const next = NEXT_STEP[job.step]
      return next ? { step: next, status: 'queued', attempts: 0 } : { step: job.step, status: 'done', attempts: 0 }
    }
    case 'fail': {
      const attempts = job.attempts + 1
      return { step: job.step, status: attempts > MAX_RETRIES ? 'failed' : 'queued', attempts }
    }
  }
}
