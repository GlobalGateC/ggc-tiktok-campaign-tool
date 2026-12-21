export const MAX_COMBINED = 3

export class CombineError extends Error {}

export type TopicText = { title: string; angle: string; why_now: string }

/** Joins two or three ideas into one topic, so they become a single script and a single video. */
export function combineTopics(topics: TopicText[]): TopicText {
  if (topics.length < 2 || topics.length > MAX_COMBINED) throw new CombineError(`Tick 2 or ${MAX_COMBINED} ideas to combine them.`)
  // Titles are often "English / Spanish": keep each language together.
  const halves = topics.map((t) => t.title.split(' / '))
  const bilingual = halves.every((h) => h.length === 2)
  const title = bilingual ? [0, 1].map((side) => halves.map((h) => h[side]).join(' + ')).join(' / ') : topics.map((t) => t.title).join(' + ')
  const ideas = topics.map((t, i) => `${i + 1}) ${bilingual ? halves[i][0] : t.title}: ${t.angle}`)
  return {
    title,
    angle: `One video that brings these ideas together as one story. ${ideas.join(' ')}`,
    why_now: topics.map((t) => t.why_now).join(' '),
  }
}
