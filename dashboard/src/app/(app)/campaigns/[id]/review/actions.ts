'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { afterEdit, canEditCaption, decide, type VideoStatus } from '@/lib/videos/access'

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

/** For a failed topic: make it again from the start. */
export async function retryTopic(id: string): Promise<ReviewState> {
  await requireUser()
  const video = await load(id)
  if (!video) return { error: 'Video not found.' }
  if (video.status !== 'failed') return { error: 'Only failed videos can be made again.' }
  const db = adminClient()
  // Keep the approved scripts, so making it again does not throw away the client's edits.
  const { data: job } = await db.from('jobs').select('state').eq('topic_id', video.topic_id).maybeSingle()
  const scripts = (job?.state as { scripts?: unknown } | null)?.scripts
  const { error } = await db.from('jobs').update({ step: 'picture', status: 'queued', attempts: 0, state: scripts ? { scripts } : {}, error: null, updated_at: new Date().toISOString() }).eq('topic_id', video.topic_id)
  if (error) return { error: 'Could not start again. Try again.' }
  await db.from('videos').update({ status: 'working', fail_reason: null, updated_at: new Date().toISOString() }).eq('topic_id', video.topic_id).eq('status', 'failed')
  revalidatePath(`/campaigns/${video.campaign_id}/review`)
  return { ok: 'Started again.' }
}
