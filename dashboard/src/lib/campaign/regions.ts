import type { RegionInput } from './budgetSplit'

export type RegionName = 'United States' | 'Latin America' | 'Europe' | 'Asia'

/**
 * Starting estimates, not measured data: `weight` is fit with the goal and number of the right people,
 * `costIndex` is ad cost against average. After real campaigns these should come from results.
 */
export const REGIONS: Record<RegionName, { countries: string[]; weight: number; costIndex: number }> = {
  'United States': { countries: ['United States'], weight: 1.6, costIndex: 1.0 },
  'Latin America': {
    countries: ['Mexico', 'Colombia', 'Brazil', 'Argentina', 'Chile', 'Peru', 'Ecuador', 'Dominican Republic', 'Panama', 'Costa Rica', 'Guatemala', 'Uruguay'],
    weight: 1.05,
    costIndex: 0.75,
  },
  Europe: { countries: ['Spain', 'Germany', 'France', 'Italy', 'United Kingdom', 'Netherlands', 'Portugal', 'Poland'], weight: 1.0, costIndex: 1.1 },
  Asia: { countries: ['China', 'India', 'Japan', 'South Korea', 'Vietnam', 'Singapore', 'Thailand', 'Indonesia', 'Taiwan'], weight: 0.8, costIndex: 0.8 },
}

export const REGION_ORDER = Object.keys(REGIONS) as RegionName[]

/** The regions that contain at least one of the selected countries, in a fixed order. */
export function regionInputsFor(countries: string[]): RegionInput[] {
  return REGION_ORDER.filter((name) => REGIONS[name].countries.some((c) => countries.includes(c))).map((name) => ({
    name,
    weight: REGIONS[name].weight,
    costIndex: REGIONS[name].costIndex,
  }))
}
