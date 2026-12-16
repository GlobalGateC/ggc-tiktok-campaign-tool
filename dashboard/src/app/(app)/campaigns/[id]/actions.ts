'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { getServerEnv } from '@/lib/env'
import { generateStrategy } from '@/lib/ai/claude'
import { stubTopics } from '@/lib/ai/stub'
import type { Language, Objective } from '@/lib/ai/types'
import { planPicks } from '@/lib/jobs/plan'
import { canManageTeam } from '@/lib/auth/team'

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

/** Creates the work for the chosen topics: one job per topic, one video per topic per language. */
export async function pickTopicsAction(campaignId: string, _: SplitState, form: FormData): Promise<SplitState> {
  await requireUser()
  const db = adminClient()
  const { data: c } = await db.from('campaigns').select('languages').eq('id', campaignId).maybeSingle()
  if (!c) return { error: 'Campaign not found.' }
  const { data: topics } = await db.from('topics').select('id, picked').eq('campaign_id', campaignId)

  let plan
  try {
    plan = planPicks(topics ?? [], form.getAll('topicId').map(String), c.languages as Language[])
  } catch {
    return { error: 'Tick at least one topic.' }
  }
  if (plan.jobs.length === 0) return { error: 'Those topics were already picked.' }

  const ids = plan.jobs.map((j) => j.topic_id)
  const { error: jobError } = await db.from('jobs').insert(plan.jobs)
  if (jobError) return { error: 'Could not start the videos. Try again.' }
  const videos = await db.from('videos').insert(plan.videos.map((v) => ({ ...v, campaign_id: campaignId })))
  if (videos.error) {
    await db.from('jobs').delete().in('topic_id', ids)
    return { error: 'Could not start the videos. Try again.' }
  }
  await db.from('topics').update({ picked: true }).in('id', ids)
  revalidatePath(`/campaigns/${campaignId}/strategy`)
  return { ok: `${ids.length} topic${ids.length === 1 ? '' : 's'} sent to make. The videos appear in Review as they finish.` }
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
