'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { afterEdit, canEditCaption, decide, type VideoStatus } from '@/lib/videos/access'
import { canRemakeVoice, planVoiceRemake, validateVoiceEdit, VoiceEditError } from '@/lib/videos/voiceEdit'
import { planRetry } from '@/lib/jobs/retry'
import type { JobState } from '@/lib/jobs/runner'
import type { Language } from '@/lib/ai/types'

export type ReviewState = { error?: string; ok?: string } | undefined

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function load(id: string) {
  if (!UUID.test(id)) return null
  const { data } = await adminClient().from('videos').select('id, campaign_id, topic_id, status').eq('id', id).maybeSingle()
  return data as { id: string; campaign_id: string; topic_id: string; status: VideoStatus } | null
}

export async function approveVideo(id: string): Promise<ReviewState> {
  const user = await requireUser()
  const video = await load(id)
  if (!video) return { error: 'Video not found.' }
  if (decide(video, 'approve') === null) return { error: 'This video cannot be approved right now.' }
  const { error } = await adminClient()
    .from('videos')
    .update({ status: 'approved', approved_by: user.id, approved_at: new Date().toISOString(), reject_reason: null, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) return { error: 'Could not approve. Try again.' }
  revalidatePath(`/campaigns/${video.campaign_id}/review`)
  return { ok: 'Approved.' }
}

export async function rejectVideo(id: string, reason: string): Promise<ReviewState> {
  await requireUser()
  const video = await load(id)
  if (!video) return { error: 'Video not found.' }
  if (decide(video, 'reject') === null) return { error: 'This video cannot be rejected right now.' }
  const { error } = await adminClient()
    .from('videos')
    .update({ status: 'rejected', reject_reason: reason.trim().slice(0, 500) || null, approved_by: null, approved_at: null, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) return { error: 'Could not reject. Try again.' }
  revalidatePath(`/campaigns/${video.campaign_id}/review`)
  return { ok: 'Rejected.' }
}

/** Editing a decided video sends it back to waiting: the new text needs a new decision. */
export async function editCaption(id: string, caption: string): Promise<ReviewState> {
  await requireUser()
  const video = await load(id)
  if (!video) return { error: 'Video not found.' }
  if (!canEditCaption(video)) return { error: 'This video cannot be edited right now.' }
  const text = caption.trim()
  if (!text) return { error: 'The caption cannot be empty.' }
  if (text.length > 2200) return { error: 'TikTok captions can be at most 2,200 characters.' }
  const { error } = await adminClient()
    .from('videos')
    .update({ caption: text, status: afterEdit(video), approved_by: null, approved_at: null, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) return { error: 'Could not save the caption. Try again.' }
  revalidatePath(`/campaigns/${video.campaign_id}/review`)
  return { ok: video.status === 'waiting' ? 'Caption saved.' : 'Caption saved. The video needs a new approval.' }
}

/**
 * Re-makes only the voice-over of one video. The words change, the clips and pictures do not, so nothing is paid to
 * the video service again. The job is queued to render just this language from the stored clips.
 */
export async function remakeVoiceOver(id: string, narrations: string[]): Promise<ReviewState> {
  await requireUser()
  if (!UUID.test(id)) return { error: 'Video not found.' }
  const db = adminClient()
  const { data: video } = await db.from('videos').select('id, campaign_id, topic_id, status, language').eq('id', id).maybeSingle()
  if (!video) return { error: 'Video not found.' }
  if (!canEditCaption(video as { status: VideoStatus })) return { error: 'This video cannot be changed right now.' }
  const language = video.language as Language

  const { data: job } = await db.from('jobs').select('id, status, state').eq('topic_id', video.topic_id).maybeSingle()
  if (!job || job.status !== 'done') return { error: 'A video of this topic is still being made. Try again when it finishes.' }
  const state = (job.state ?? {}) as JobState
  if (!canRemakeVoice(state)) return { error: 'The video files of this topic were deleted, so the voice-over cannot be made again.' }
  const script = state.scripts?.[language]
  if (!script) return { error: 'This video has no script to change.' }

  let lines: string[]
  try {
    lines = validateVoiceEdit(script, narrations, language)
  } catch (error) {
    return { error: error instanceof VoiceEditError ? error.message : 'Check the lines and try again.' }
  }
  const next = planVoiceRemake(state, language, lines)

  // Only one request may start it: the job must still be done when it is queued.
  const { data: queued } = await db
    .from('jobs')
    .update({ step: 'render', status: 'queued', attempts: 0, state: next, error: null, updated_at: new Date().toISOString() })
    .eq('id', job.id)
    .eq('status', 'done')
    .select('id')
  if (!queued || queued.length === 0) return { error: 'This video is already being changed. Try again in a minute.' }
  await db
    .from('videos')
    .update({ status: 'working', script: next.scripts![language], approved_by: null, approved_at: null, reject_reason: null, fail_reason: null, updated_at: new Date().toISOString() })
    .eq('id', id)
  revalidatePath(`/campaigns/${video.campaign_id}/review`)
  return { ok: 'The voice-over is being made again. This takes a minute or two.' }
}

/** For a failed video: make it again, keeping every picture and clip already paid for. */
export async function retryTopic(id: string): Promise<ReviewState> {
  await requireUser()
  const video = await load(id)
  if (!video) return { error: 'Video not found.' }
  if (video.status !== 'failed') return { error: 'Only failed videos can be made again.' }
  const db = adminClient()
  const { data: job } = await db.from('jobs').select('state, error').eq('topic_id', video.topic_id).eq('status', 'failed').maybeSingle()
  if (!job) return { error: 'This topic is already being made again.' }
  const { data: failed } = await db.from('videos').select('language').eq('topic_id', video.topic_id).eq('status', 'failed')
  const plan = planRetry({ state: (job.state ?? {}) as JobState, error: job.error }, (failed ?? []).map((v) => v.language as Language))

  // Only a job that is still failed is restarted, so a second click cannot reset one that is running.
  const { data: restarted, error } = await db
    .from('jobs')
    .update({ ...plan, attempts: 0, error: null, updated_at: new Date().toISOString() })
    .eq('topic_id', video.topic_id)
    .eq('status', 'failed')
    .select('id')
  if (error) return { error: 'Could not start again. Try again.' }
  if (!restarted || restarted.length === 0) return { error: 'This topic is already being made again.' }
  await db.from('videos').update({ status: 'working', fail_reason: null, updated_at: new Date().toISOString() }).eq('topic_id', video.topic_id).eq('status', 'failed')
  revalidatePath(`/campaigns/${video.campaign_id}/review`)
  revalidatePath(`/campaigns/${video.campaign_id}/pictures`)
  if (plan.status === 'review') return { ok: 'Open the Pictures tab, change the picture that is not approved, then press Make the videos.' }
  return { ok: 'Started again.' }
}
