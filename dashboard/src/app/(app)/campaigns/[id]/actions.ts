'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { getServerEnv } from '@/lib/env'
import { generateStrategy } from '@/lib/ai/claude'
import { stubTopics } from '@/lib/ai/stub'
import type { Language, Objective, StrategyInput, VideoScript } from '@/lib/ai/types'
import { planPicks } from '@/lib/jobs/plan'
import { campaignInput, writeScripts } from '@/lib/scripts/writeScripts'
import { CombineError, combineTopics, type TopicText } from '@/lib/scripts/combineTopics'
import { canManageTeam } from '@/lib/auth/team'
import { runDeleteCampaign } from '@/lib/jobs/deleteCampaign'
import { liveDeleteDeps } from '@/lib/jobs/liveDelete'

export type SplitState = { error?: string; ok?: string } | undefined

/** Saves the amounts the team adjusted. They must add up to the campaign budget. */
export async function saveBudgetSplit(campaignId: string, _: SplitState, form: FormData): Promise<SplitState> {
  await requireUser()
  const db = adminClient()
  const { data: campaign } = await db.from('campaigns').select('budget_usd, budget_split, countries').eq('id', campaignId).maybeSingle()
  if (!campaign) return { error: 'Campaign not found.' }

  const current = (campaign.budget_split ?? []) as { region: string; amountUsd: number; share: number; reason: string }[]
  const next = current.map((a, i) => ({ ...a, amountUsd: Math.round(Number(form.get(`amount-${i}`)) * 100) / 100 }))
  if (next.some((a) => !Number.isFinite(a.amountUsd) || a.amountUsd < 0)) return { error: 'Enter an amount of zero or more for every region.' }

  const total = Math.round(next.reduce((s, a) => s + a.amountUsd, 0) * 100) / 100
  const budget = Number(campaign.budget_usd)
  if (total !== budget) return { error: `The amounts add up to $${total.toLocaleString('en-US')}, but the budget is $${budget.toLocaleString('en-US')}.` }

  const withShares = next.map((a) => ({ ...a, share: Math.round((a.amountUsd / budget) * 10000) / 10000 }))
  const { error } = await db.from('campaigns').update({ budget_split: withShares }).eq('id', campaignId)
  if (error) return { error: 'Could not save. Try again.' }
  revalidatePath(`/campaigns/${campaignId}`)
  return { ok: 'Budget split saved.' }
}

/** Suggests topics. Topics already picked stay; the rest are replaced by fresh suggestions. */
export async function generateStrategyAction(campaignId: string): Promise<SplitState> {
  await requireUser()
  const db = adminClient()
  const { data: c } = await db.from('campaigns').select('*').eq('id', campaignId).maybeSingle()
  if (!c) return { error: 'Campaign not found.' }
  const { data: guide } = await db.from('settings').select('value').eq('key', 'brand_guide').maybeSingle()

  let topics
  try {
    topics =
      getServerEnv().aiMode === 'stub'
        ? stubTopics()
        : await generateStrategy({
            campaignType: c.type,
            countries: c.countries,
            objective: c.objective as Objective,
            audience: c.audience,
            languages: c.languages as Language[],
            brandGuide: typeof guide?.value === 'string' ? guide.value : '',
          })
  } catch {
    return { error: 'The AI could not suggest topics just now. Try again in a minute.' }
  }

  await db.from('topics').delete().eq('campaign_id', campaignId).eq('picked', false)
  const { error } = await db.from('topics').insert(topics.map((t) => ({ campaign_id: campaignId, title: t.title, angle: t.angle, why_now: t.whyNow })))
  if (error) return { error: 'Could not save the suggestions. Try again.' }
  revalidatePath(`/campaigns/${campaignId}/strategy`)
  return { ok: 'New topics are ready.' }
}

/**
 * Writes the scripts for the chosen topics and holds them for review. Nothing is made yet:
 * the pictures, clips and voice start only when someone approves a script on the Scripts tab.
 */
export async function pickTopicsAction(campaignId: string, _: SplitState, form: FormData): Promise<SplitState> {
  await requireUser()
  const db = adminClient()
  const input = await campaignInput(campaignId)
  if (!input) return { error: 'Campaign not found.' }
  const { data: topics } = await db.from('topics').select('id, title, angle, why_now, picked').eq('campaign_id', campaignId)

  let plan
  try {
    plan = planPicks(topics ?? [], form.getAll('topicId').map(String), input.languages)
  } catch {
    return { error: 'Tick at least one topic.' }
  }
  if (plan.jobs.length === 0) return { error: 'Those topics were already picked.' }

  const byId = new Map((topics ?? []).map((t) => [t.id, t]))
  if (form.get('intent') === 'combine') return writeCombinedScript(campaignId, plan.jobs.map((j) => byId.get(j.topic_id)!), input)
  const results = await Promise.allSettled(
    plan.jobs.map(async ({ topic_id }) => {
      const t = byId.get(topic_id)!
      return { topic_id, scripts: await writeScripts({ title: t.title, angle: t.angle, whyNow: t.why_now }, input) }
    }),
  )
  const written = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  const failedTitles = plan.jobs.filter((_, i) => results[i].status === 'rejected').map((j) => byId.get(j.topic_id)!.title)
  if (written.length === 0) return { error: 'The AI could not write the scripts just now. Try again in a minute.' }

  const rows = written.flatMap(({ topic_id, scripts }) =>
    scripts.map((s) => ({ campaign_id: campaignId, topic_id, language: s.language, status: 'script', script: s, caption: s.caption, hashtags: s.hashtags })),
  )
  const { error } = await db.from('videos').insert(rows)
  if (error) return { error: 'Could not save the scripts. Try again.' }
  await db.from('topics').update({ picked: true }).in('id', written.map((w) => w.topic_id))
  revalidatePath(`/campaigns/${campaignId}/strategy`)
  revalidatePath(`/campaigns/${campaignId}/scripts`)
  if (failedTitles.length > 0) return { error: `Scripts were written for ${written.length} topic${written.length === 1 ? '' : 's'}, but not for: ${failedTitles.join(', ')}. Open the Scripts tab, then pick the others again.` }
  redirect(`/campaigns/${campaignId}/scripts`)
}

/** One script from several ideas. The ideas themselves stay in the list. */
async function writeCombinedScript(campaignId: string, chosen: TopicText[], input: StrategyInput): Promise<SplitState> {
  let topic: TopicText
  try {
    topic = combineTopics(chosen)
  } catch (e) {
    if (e instanceof CombineError) return { error: e.message }
    throw e
  }
  let scripts: VideoScript[]
  try {
    scripts = await writeScripts({ title: topic.title, angle: topic.angle, whyNow: topic.why_now }, input)
  } catch {
    return { error: 'The AI could not write the script just now. Try again in a minute.' }
  }

  // Saved only once the script exists, so a failed attempt leaves nothing behind.
  const db = adminClient()
  const { data: saved } = await db.from('topics').insert({ campaign_id: campaignId, ...topic, picked: true }).select('id').single()
  if (!saved) return { error: 'Could not save the script. Try again.' }
  const { error } = await db.from('videos').insert(scripts.map((s) => ({ campaign_id: campaignId, topic_id: saved.id, language: s.language, status: 'script', script: s, caption: s.caption, hashtags: s.hashtags })))
  if (error) {
    await db.from('topics').delete().eq('id', saved.id)
    return { error: 'Could not save the script. Try again.' }
  }
  revalidatePath(`/campaigns/${campaignId}/strategy`)
  revalidatePath(`/campaigns/${campaignId}/scripts`)
  redirect(`/campaigns/${campaignId}/scripts`)
}

/** Ends a campaign. Its video files are deleted after the retention period (see Settings). */
export async function endCampaign(campaignId: string): Promise<SplitState> {
  const user = await requireUser()
  if (!canManageTeam(user)) return { error: 'Only administrators can end a campaign.' }
  const { error } = await adminClient().from('campaigns').update({ status: 'finished', ended_at: new Date().toISOString() }).eq('id', campaignId).is('ended_at', null)
  if (error) return { error: 'Could not end the campaign. Try again.' }
  revalidatePath(`/campaigns/${campaignId}`)
  return { ok: 'Campaign ended.' }
}

/** Undoes "End campaign" and stops the deletion clock. Files that were already deleted do not come back. */
export async function reopenCampaign(campaignId: string): Promise<SplitState> {
  const user = await requireUser()
  if (!canManageTeam(user)) return { error: 'Only administrators can reopen a campaign.' }
  const { error } = await adminClient().from('campaigns').update({ status: 'draft', ended_at: null }).eq('id', campaignId)
  if (error) return { error: 'Could not reopen the campaign. Try again.' }
  revalidatePath(`/campaigns/${campaignId}`)
  return { ok: 'Campaign reopened.' }
}

/** Deletes a campaign for good, with its topics, videos, jobs and stored files. Administrators only. */
export async function deleteCampaign(campaignId: string, typedName: string): Promise<SplitState> {
  const user = await requireUser()
  if (!canManageTeam(user)) return { error: 'Only administrators can delete a campaign.' }
  const result = await runDeleteCampaign(liveDeleteDeps(), campaignId, typedName)
  if (!result.ok) return { error: result.error }
  revalidatePath('/campaigns')
  redirect('/campaigns?deleted=1')
}
