import type { Language } from '../ai/types'

export type PickPlan = {
  jobs: { topic_id: string }[]
  videos: { topic_id: string; language: Language }[]
}

/**
 * Turns the topics a person ticked into rows to create: one job per topic, one video per topic per language.
 * Topics already picked are skipped, so a double click or a second tab cannot pay for the same topic twice.
 */
export function planPicks(topics: { id: string; picked: boolean }[], chosenIds: string[], languages: Language[]): PickPlan {
  if (chosenIds.length === 0) throw new Error('Pick at least one topic')
  const fresh = new Map(topics.filter((t) => !t.picked).map((t) => [t.id, t]))
  const ids = [...new Set(chosenIds)].filter((id) => fresh.has(id))
  return {
    jobs: ids.map((topic_id) => ({ topic_id })),
    videos: ids.flatMap((topic_id) => languages.map((language) => ({ topic_id, language }))),
  }
}
