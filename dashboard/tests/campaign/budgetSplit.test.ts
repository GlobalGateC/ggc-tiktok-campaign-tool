import { describe, expect, test } from 'vitest'
import { suggestSplit, type RegionInput } from '@/lib/campaign/budgetSplit'

// Example weights chosen so the plan's example ($200: 40% / 35% / 25%) comes out exactly.
const US: RegionInput = { name: 'United States', weight: 1.6, costIndex: 1.0 }
const LATAM: RegionInput = { name: 'Latin America', weight: 1.05, costIndex: 0.75 }
const ASIA: RegionInput = { name: 'Asia', weight: 0.8, costIndex: 0.8 }

const cents = (n: number) => Math.round(n * 100)

describe('suggestSplit', () => {
  test("reproduces the plan's example: $200 becomes 80 / 70 / 50", () => {
    const r = suggestSplit(200, [US, LATAM, ASIA])
    expect(r.warning).toBeNull()
    expect(r.allocations.map((a) => [a.region, a.amountUsd])).toEqual([
      ['United States', 80],
      ['Latin America', 70],
      ['Asia', 50],
    ])
    expect(r.allocations.map((a) => a.share)).toEqual([0.4, 0.35, 0.25])
  })

  test('amounts always add up to the total to the cent', () => {
    const r = suggestSplit(100.01, [{ ...US, weight: 1, costIndex: 1 }, { ...LATAM, weight: 1, costIndex: 1 }, { ...ASIA, weight: 1, costIndex: 1 }])
    expect(cents(r.allocations.reduce((s, a) => s + a.amountUsd, 0))).toBe(10001)
  })

  test('a budget too small for every region drops the weakest and warns', () => {
    const r = suggestSplit(100, [US, LATAM, ASIA])
    expect(r.allocations.map((a) => a.region)).toEqual(['United States', 'Latin America'])
    expect(r.warning).toMatch(/fewer regions/i)
    expect(cents(r.allocations.reduce((s, a) => s + a.amountUsd, 0))).toBe(10000)
  })

  test('a very small budget goes to the single best region with a warning', () => {
    const r = suggestSplit(40, [US, LATAM, ASIA])
    expect(r.allocations).toHaveLength(1)
    expect(r.allocations[0]).toMatchObject({ region: 'United States', amountUsd: 40, share: 1 })
    expect(r.warning).not.toBeNull()
  })

  test('every region gets a plain-language reason, and cheap ads are mentioned', () => {
    const r = suggestSplit(200, [US, LATAM, ASIA])
    for (const a of r.allocations) expect(a.reason.length).toBeGreaterThan(5)
    expect(r.allocations.find((a) => a.region === 'Latin America')!.reason).toMatch(/cost less/i)
  })

  test('no regions or a budget that is not positive throws', () => {
    expect(() => suggestSplit(200, [])).toThrow()
    expect(() => suggestSplit(0, [US])).toThrow()
  })
})
