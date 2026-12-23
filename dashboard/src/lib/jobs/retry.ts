import type { Language } from '../ai/types'
import { canRemakeVoice, planRenderRetry } from '../videos/voiceEdit'
import type { JobState } from './runner'
import type { JobStatus, JobStep } from './state'

export type RetryPlan = { step: JobStep; status: Extract<JobStatus, 'queued' | 'review'>; state: JobState }

/** Whether a job failed because the video service would not accept a picture. */
export const rejectedByContentCheck = (error: string) => /moderation|nsfw|content/i.test(error)

/**
 * How to make a failed topic again without paying twice: whatever is already stored is kept.
 * A picture the content check rejected cannot simply be sent again, so that job waits for the client to change it.
 */
export function planRetry(job: { state: JobState; error: string | null }, failedLanguages: Language[]): RetryPlan {
  const { state } = job
  if (canRemakeVoice(state)) return { step: 'render', status: 'queued', state: planRenderRetry(state, failedLanguages) }

  const pictures = state.pictures ?? []
  if (pictures.length === 0) return { step: 'picture', status: 'queued', state: state.scripts ? { scripts: state.scripts } : {} }

  // A clip that failed needs a new key. A pending one keeps its key, and a started one is already paid for.
  const clips = state.clips?.map((c) => (c.status === 'failed' ? { key: crypto.randomUUID(), status: 'pending' as const } : c))
  const kept: JobState = clips ? { ...state, clips } : state
  if (!rejectedByContentCheck(job.error ?? '')) return { step: 'clips', status: 'queued', state: kept }

  const pictureApproved = pictures.map((_, i) => clips?.[i]?.status === 'done' || clips?.[i]?.status === 'started')
  return { step: 'clips', status: 'review', state: { ...kept, pictureApproved } }
}
