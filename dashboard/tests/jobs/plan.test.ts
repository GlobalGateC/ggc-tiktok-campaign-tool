import { describe, expect, it } from 'vitest'
import { planPicks } from '@/lib/jobs/plan'

describe('planPicks', () => {
  const topics = [
    { id: 't1', picked: false },
    { id: 't2', picked: false },
    { id: 't3', picked: true },
  ]

  it('makes one job per new topic and one video per topic per language', () => {
    const plan = planPicks(topics, ['t1', 't2'], ['en', 'es'])
    expect(plan.jobs).toEqual([{ topic_id: 't1' }, { topic_id: 't2' }])
    expect(plan.videos).toEqual([
      { topic_id: 't1', language: 'en' },
      { topic_id: 't1', language: 'es' },
      { topic_id: 't2', language: 'en' },
      { topic_id: 't2', language: 'es' },
    ])
  })

  it('skips topics already picked, so a double click cannot pay twice', () => {
    expect(planPicks(topics, ['t3'], ['en']).jobs).toEqual([])
  })

  it('ignores ids that are not topics of this campaign and repeated ids', () => {
    const plan = planPicks(topics, ['t1', 't1', 'nope'], ['en'])
    expect(plan.jobs).toEqual([{ topic_id: 't1' }])
  })

  it('refuses an empty pick', () => {
    expect(() => planPicks(topics, [], ['en'])).toThrow(/at least one topic/i)
  })
})
