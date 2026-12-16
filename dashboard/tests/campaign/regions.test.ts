import { describe, expect, test } from 'vitest'
import { REGIONS, regionInputsFor } from '@/lib/campaign/regions'

describe('regions', () => {
  test('every country belongs to exactly one region', () => {
    const all = Object.values(REGIONS).flatMap((r) => r.countries)
    expect(new Set(all).size).toBe(all.length)
  })

  test('selected countries give their regions once each, in a fixed order', () => {
    const r = regionInputsFor(['Colombia', 'Mexico', 'United States'])
    expect(r.map((x) => x.name)).toEqual(['United States', 'Latin America'])
  })

  test('each region input carries a positive weight and cost index', () => {
    for (const r of regionInputsFor(['United States', 'Mexico', 'Spain', 'Japan'])) {
      expect(r.weight).toBeGreaterThan(0)
      expect(r.costIndex).toBeGreaterThan(0)
    }
  })

  test('unknown countries are ignored', () => {
    expect(regionInputsFor(['Atlantis'])).toEqual([])
  })
})
