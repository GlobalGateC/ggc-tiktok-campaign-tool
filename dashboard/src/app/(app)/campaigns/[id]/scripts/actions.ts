'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import type { Language, VideoScript } from '@/lib/ai/types'
import { applyScriptEdit, ScriptEditError } from '@/lib/scripts/scriptEdit'
import { campaignInput, writeScripts } from '@/lib/scripts/writeScripts'

export type ScriptState = { error?: string; ok?: string } | undefined

type DraftRow = { id: string; language: Language; script: VideoScript }

async function drafts(campaignId: string, topicId: string): Promise<DraftRow[]> {
  const { data } = await adminClient().from('videos').select('id, language, script').eq('campaign_id', campaignId).eq('topic_id', topicId).eq('status', 'script')
  return (data ?? []) as DraftRow[]
}

/** Saves the edits for one topic and, when the person chose to, approves it: the videos are then made from these exact scripts. */
export async function approveTopic(campaignId: string, topicId: string, _: ScriptState, form: FormData): Promise<ScriptState> {
  await requireUser()
  const rows = await drafts(campaignId, topicId)
  if (rows.length === 0) return { error: 'These scripts were already approved or no longer exist.' }

  const edited: { id: string; script: VideoScript }[] = []
  try {
    for (const row of rows) {
      const narrations = row.script.scenes.map((_, i) => String(form.get(`narration-${row.language}-${i}`) ?? ''))
      const caption = String(form.get(`caption-${row.language}`) ?? '')
      // One description per scene, shared by every language: each scene has a single picture.
      const visuals = row.script.scenes.map((_, i) => String(form.get(`visual-${i}`) ?? ''))
      edited.push({ id: row.id, script: applyScriptEdit(row.script, { narrations, caption, visuals }) })
    }
  } catch (e) {
    if (e instanceof ScriptEditError) return { error: e.message }
    throw e
  }

  const db = adminClient()
  for (const { id, script } of edited) {
    const { error } = await db.from('videos').update({ script, caption: script.caption, updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'script')
    if (error) return { error: 'Could not save the changes. Try again.' }
  }

  if (form.get('intent') !== 'approve') {
    revalidatePath(`/campaigns/${campaignId}/scripts`)
    return { ok: 'Changes saved.' }
  }

  // The job row is unique per topic, so a double click cannot start the same videos twice.
  const scripts = Object.fromEntries(edited.map(({ script }) => [script.language, script]))
  const { error: jobError } = await db.from('jobs').insert({ topic_id: topicId, state: { scripts } })
  if (jobError) return { error: 'These videos were already started.' }
  await db.from('videos').update({ status: 'working', updated_at: new Date().toISOString() }).eq('campaign_id', campaignId).eq('topic_id', topicId).eq('status', 'script')
  revalidatePath(`/campaigns/${campaignId}/scripts`)
  revalidatePath(`/campaigns/${campaignId}/review`)
  redirect(`/campaigns/${campaignId}/pictures`)
}

/** Throws away the draft scripts of one topic and writes new ones. */
export async function regenerateScripts(campaignId: string, topicId: string): Promise<ScriptState> {
  await requireUser()
  const rows = await drafts(campaignId, topicId)
  if (rows.length === 0) return { error: 'These scripts were already approved or no longer exist.' }
  const db = adminClient()
  const [input, { data: topic }] = await Promise.all([
    campaignInput(campaignId),
    db.from('topics').select('title, angle, why_now').eq('id', topicId).eq('campaign_id', campaignId).maybeSingle(),
  ])
  if (!input || !topic) return { error: 'Topic not found.' }
  let scripts: VideoScript[]
  try {
    scripts = await writeScripts({ title: topic.title, angle: topic.angle, whyNow: topic.why_now }, input)
  } catch {
    return { error: 'The AI could not write a new script just now. Try again in a minute.' }
  }
  for (const s of scripts) {
    await db.from('videos').update({ script: s, caption: s.caption, hashtags: s.hashtags, updated_at: new Date().toISOString() }).eq('campaign_id', campaignId).eq('topic_id', topicId).eq('language', s.language).eq('status', 'script')
  }
  revalidatePath(`/campaigns/${campaignId}/scripts`)
  return { ok: 'New scripts written.' }
}
