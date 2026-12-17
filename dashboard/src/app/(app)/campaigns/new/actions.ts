'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { campaignInput } from '@/lib/campaign/schema'
import { regionInputsFor } from '@/lib/campaign/regions'
import { suggestSplit } from '@/lib/campaign/budgetSplit'

export type NewCampaignState = {
  error?: string
  fieldErrors?: Record<string, string>
  values?: { name: string; type: string; budgetUsd: string; objective: string; audience: string; countries: string[]; languages: string[] }
}

export async function createCampaign(_: NewCampaignState | undefined, form: FormData): Promise<NewCampaignState> {
  const user = await requireUser()
  const values = {
    name: String(form.get('name') ?? ''),
    type: String(form.get('type') ?? ''),
    budgetUsd: String(form.get('budgetUsd') ?? ''),
    objective: String(form.get('objective') ?? ''),
    audience: String(form.get('audience') ?? ''),
    countries: form.getAll('countries').map(String),
    languages: form.getAll('languages').map(String),
  }
  const parsed = campaignInput.safeParse(values)
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message
    return { fieldErrors, values }
  }
  const c = parsed.data
  const { allocations } = suggestSplit(c.budgetUsd, regionInputsFor(c.countries))

  const { data, error } = await adminClient()
    .from('campaigns')
    .insert({
      name: c.name,
      type: c.type,
      countries: c.countries,
      budget_usd: c.budgetUsd,
      objective: c.objective,
      audience: c.audience,
      languages: c.languages,
      budget_split: allocations,
      created_by: user.id,
    })
    .select('id')
    .single()
  if (error || !data) return { error: 'Could not save the campaign. Try again.', values }
  redirect(`/campaigns/${data.id}/strategy`)
}
