'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { liveRunnerDeps } from '@/lib/jobs/liveDeps'
import { checkSpend } from '@/lib/jobs/budget'
import type { JobRow, JobState } from '@/lib/jobs/runner'
import { deleteFiles } from '@/lib/storage/storage'
import { toVerticalJpeg } from '@/lib/media/vertical'
import { makeNewPicture } from '@/lib/pictures/make'
import {
  allApproved, approveAll, assertScene, editSceneDescription, PictureReviewError, replacePicture, restorePicture, setApproved, validateUpload,
} from '@/lib/pictures/review'

export type PictureState = { error?: string; ok?: string } | undefined

type Held = { id: string; state: JobState; spent: number; updatedAt: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const round = (n: number) => Math.round(n * 1000) / 1000

async function loadHeld(campaignId: string, topicId: string): Promise<Held | null> {
  if (!UUID.test(campaignId) || !UUID.test(topicId)) return null
  const { data } = await adminClient()
    .from('jobs')
    .select('id, state, spent_usd, updated_at, topics!inner(campaign_id)')
    .eq('topic_id', topicId)
    .eq('topics.campaign_id', campaignId)
    .eq('status', 'review')
    .maybeSingle()
  return data ? { id: data.id, state: (data.state ?? {}) as JobState, spent: Number(data.spent_usd), updatedAt: data.updated_at } : null
}

/**
 * Saves a change to the held job. The save only goes through if nobody changed the job since it was read;
 * if someone did (two clicks at once), the change is applied again on top of the newer state, so neither
 * the pictures nor the money spent are overwritten. `spendUsd` is added to what the job has spent.
 */
async function commit(campaignId: string, topicId: string, first: Held, build: (state: JobState) => JobState, spendUsd = 0): Promise<boolean> {
  let current: Held | null = first
  for (let attempt = 0; attempt < 4 && current; attempt++) {
    const next = build(current.state)
    const { data, error } = await adminClient()
      .from('jobs')
      .update({ state: next, spent_usd: round(current.spent + spendUsd), updated_at: new Date().toISOString() })
      .eq('id', current.id)
      .eq('status', 'review')
      .eq('updated_at', current.updatedAt)
      .select('id')
    if (error) return false
    if (data && data.length > 0) return true
    current = await loadHeld(campaignId, topicId)
  }
  return false
}

const GONE = { error: 'These pictures were already approved, or no longer exist.' }
const SAVE_FAILED = { error: 'Could not save. Try again.' }

function plain(e: unknown, fallback: string): PictureState {
  return { error: e instanceof PictureReviewError || (e instanceof Error && /could not read that picture/i.test(e.message)) ? (e as Error).message : fallback }
}

/** Makes a new picture for one scene from the description in the box. Costs about $0.11. */
export async function makeNewPictureAction(campaignId: string, topicId: string, index: number, description: string): Promise<PictureState> {
  await requireUser()
  const held = await loadHeld(campaignId, topicId)
  if (!held) return GONE
  const deps = liveRunnerDeps()
  try {
    assertScene(held.state, index)
    const described = editSceneDescription(held.state, index, description)
    const ctx = await deps.loadContext({ id: held.id, topic_id: topicId, step: 'clips', attempts: 0, spent_usd: held.spent, state: held.state } as JobRow)
    if (checkSpend(ctx.campaignSpentUsd, ctx.capUsd, deps.providers.imageUsd) === 'blocked') return { error: 'The spending limit for this campaign has been reached. Raise it in Settings to make more pictures.' }
    const { picture, usd } = await makeNewPicture(deps, { jobId: held.id, state: described, index })
    const saved = await commit(campaignId, topicId, held, (s) => replacePicture(editSceneDescription(s, index, description), index, picture), usd)
    return saved ? finish(campaignId, 'New picture ready.') : SAVE_FAILED
  } catch (e) {
    return plain(e, 'The picture could not be made just now. Try again in a minute.')
  }
}

/** Replaces one scene's picture with the client's own. */
export async function uploadPictureAction(campaignId: string, topicId: string, index: number, form: FormData): Promise<PictureState> {
  await requireUser()
  const held = await loadHeld(campaignId, topicId)
  if (!held) return GONE
  const file = form.get('file')
  if (!(file instanceof File)) return { error: 'Choose a picture to upload.' }
  try {
    assertScene(held.state, index)
    validateUpload(file.type, file.size)
    const jpeg = await toVerticalJpeg(new Uint8Array(await file.arrayBuffer()))
    const path = `jobs/${held.id}/picture-${index + 1}-upload-${Date.now().toString(36)}.jpg`
    await liveRunnerDeps().store.put(path, jpeg, 'image/jpeg')
    return (await commit(campaignId, topicId, held, (s) => replacePicture(s, index, { path, mime: 'image/jpeg' }))) ? finish(campaignId, 'Your picture is in.') : SAVE_FAILED
  } catch (e) {
    return plain(e, 'Could not use that picture. Try another one.')
  }
}

async function change(campaignId: string, topicId: string, edit: (s: JobState) => JobState, ok: string): Promise<PictureState> {
  await requireUser()
  const held = await loadHeld(campaignId, topicId)
  if (!held) return GONE
  try {
    return (await commit(campaignId, topicId, held, edit)) ? finish(campaignId, ok) : SAVE_FAILED
  } catch (e) {
    return plain(e, 'Could not do that. Try again.')
  }
}

function finish(campaignId: string, ok: string): PictureState {
  revalidatePath(`/campaigns/${campaignId}/pictures`)
  return { ok }
}

export async function restorePictureAction(campaignId: string, topicId: string, index: number) {
  return change(campaignId, topicId, (s) => restorePicture(s, index), 'Went back to the earlier picture.')
}
export async function setPictureApprovedAction(campaignId: string, topicId: string, index: number, value: boolean) {
  return change(campaignId, topicId, (s) => setApproved(s, index, value), value ? 'Picture approved.' : 'Approval removed.')
}
export async function approveAllPicturesAction(campaignId: string, topicId: string) {
  return change(campaignId, topicId, approveAll, 'All pictures approved.')
}

/** Replaces every picture with a new one. Costs about six pictures. */
export async function makeNewSetAction(campaignId: string, topicId: string): Promise<PictureState> {
  await requireUser()
  const held = await loadHeld(campaignId, topicId)
  if (!held) return GONE
  const deps = liveRunnerDeps()
  const count = held.state.pictures?.length ?? 0
  try {
    const ctx = await deps.loadContext({ id: held.id, topic_id: topicId, step: 'clips', attempts: 0, spent_usd: held.spent, state: held.state } as JobRow)
    if (checkSpend(ctx.campaignSpentUsd, ctx.capUsd, deps.providers.imageUsd * count) === 'blocked') return { error: 'The spending limit for this campaign has been reached. Raise it in Settings to make more pictures.' }
    // Picture 1 first, because the other scenes use it as their reference.
    const first = await makeNewPicture(deps, { jobId: held.id, state: held.state, index: 0 })
    let state = replacePicture(held.state, 0, first.picture)
    const rest = await Promise.all(Array.from({ length: count - 1 }, (_, k) => makeNewPicture(deps, { jobId: held.id, state, index: k + 1 })))
    rest.forEach((r, k) => (state = replacePicture(state, k + 1, r.picture)))
    const usd = first.usd + rest.reduce((sum, r) => sum + r.usd, 0)
    const made = [first.picture, ...rest.map((r) => r.picture)]
    const saved = await commit(campaignId, topicId, held, (s) => made.reduce((acc, picture, i) => replacePicture(acc, i, picture), s), usd)
    return saved ? finish(campaignId, 'A whole new set is ready.') : SAVE_FAILED
  } catch (e) {
    return plain(e, 'The pictures could not be made just now. Try again in a minute.')
  }
}

/** Puts the scripts back on the Scripts tab (with any changed scene descriptions) and throws the pictures away. */
export async function backToScriptAction(campaignId: string, topicId: string): Promise<PictureState> {
  await requireUser()
  const held = await loadHeld(campaignId, topicId)
  if (!held) return GONE
  const db = adminClient()
  for (const script of Object.values(held.state.scripts ?? {})) {
    if (!script) continue
    await db.from('videos').update({ script, caption: script.caption, status: 'script', updated_at: new Date().toISOString() }).eq('campaign_id', campaignId).eq('topic_id', topicId).eq('language', script.language)
  }
  const files = [...(held.state.pictures ?? []), ...(held.state.pictureHistory ?? []).flat()].map((p) => p.path)
  await db.from('jobs').delete().eq('id', held.id).eq('status', 'review')
  await deleteFiles('videos', files).catch(() => {})
  revalidatePath(`/campaigns/${campaignId}/pictures`)
  redirect(`/campaigns/${campaignId}/scripts`)
}

/** Starts the video clips, voice and subtitles from the approved pictures. */
export async function startVideosAction(campaignId: string, topicId: string): Promise<PictureState> {
  await requireUser()
  const held = await loadHeld(campaignId, topicId)
  if (!held) return GONE
  if (!allApproved(held.state)) return { error: 'Approve every picture first.' }
  const { error } = await adminClient().from('jobs').update({ status: 'queued', updated_at: new Date().toISOString() }).eq('id', held.id).eq('status', 'review')
  if (error) return SAVE_FAILED
  revalidatePath(`/campaigns/${campaignId}/review`)
  redirect(`/campaigns/${campaignId}/review`)
}
