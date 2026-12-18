import { adminClient } from '@/lib/supabase/admin'
import { getServerEnv } from '@/lib/env'
import { generateScript } from '@/lib/ai/claude'
import { parsePeopleMix } from '@/lib/campaign/peopleMix'
import { stubProviders } from '@/lib/ai/stub'
import type { Language, Objective, StrategyInput, Topic, VideoScript } from '@/lib/ai/types'

/** What the AI is told about a campaign: its facts plus the brand guide saved in Settings. */
export async function campaignInput(campaignId: string): Promise<StrategyInput | null> {
  const db = adminClient()
  const { data: c } = await db.from('campaigns').select('*').eq('id', campaignId).maybeSingle()
  if (!c) return null
  const { data: guide } = await db.from('settings').select('value').eq('key', 'brand_guide').maybeSingle()
  return {
    campaignType: c.type,
    countries: c.countries,
    objective: c.objective as Objective,
    audience: c.audience,
    languages: c.languages as Language[],
    peopleMix: parsePeopleMix(c.people_mix),
    brandGuide: typeof guide?.value === 'string' ? guide.value : '',
  }
}

/** One script per language for a topic. Throws if any language fails, so a topic is never half written. */
export async function writeScripts(topic: Topic, input: StrategyInput): Promise<VideoScript[]> {
  const write = getServerEnv().aiMode === 'stub' ? stubProviders().script : generateScript
  return Promise.all(input.languages.map((language) => write(topic, language, input)))
}
