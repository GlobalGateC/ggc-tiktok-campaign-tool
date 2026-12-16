import { describe, expect, test } from 'vitest'
import { checkSpend } from '@/lib/jobs/budget'

describe('checkSpend', () => {
  test('blocks when the next cost would pass the cap', () => {
    expect(checkSpend(149, 150, 2.65)).toBe('blocked')
  })
  test('allows when there is room', () => {
    expect(checkSpend(100, 150, 2.65)).toBe('ok')
  })
  test('allows spending exactly up to the cap', () => {
    expect(checkSpend(147.35, 150, 2.65)).toBe('ok')
  })
  test('blocks when already over the cap, even for a free step', () => {
    expect(checkSpend(151, 150, 0)).toBe('blocked')
  })
  test('blocks on a cost that is not a real number', () => {
    expect(checkSpend(0, 150, Number.NaN)).toBe('blocked')
  })
})
