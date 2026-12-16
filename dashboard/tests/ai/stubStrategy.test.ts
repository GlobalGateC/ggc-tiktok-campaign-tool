import { describe, expect, it } from 'vitest'
import { stubTopics } from '@/lib/ai/stub'

describe('stubTopics', () => {
  it('returns five complete topics without any network', () => {
    const topics = stubTopics()
    expect(topics).toHaveLength(5)
    for (const t of topics) {
      expect(t.title).toBeTruthy()
      expect(t.angle).toBeTruthy()
      expect(t.whyNow).toBeTruthy()
    }
  })
})
