export type RegionInput = {
  name: string
  /** How well the region fits the goal and how many of the right people are there (1 = average). */
  weight: number
  /** How expensive ads are compared with average (1 = average). */
  costIndex: number
}

export type Allocation = { region: string; amountUsd: number; share: number; reason: string }
export type SplitResult = { allocations: Allocation[]; warning: string | null }

/** Below this, a region cannot run a meaningful test (my call, adjustable). */
export const MIN_PER_REGION_USD = 30

const score = (r: RegionInput) => r.weight / r.costIndex

function reasonFor(r: RegionInput): string {
  const parts: string[] = []
  if (r.weight >= 1.3) parts.push('strong fit with your goal')
  if (r.costIndex < 0.9) parts.push('ads cost less here, so the money reaches more people')
  if (r.costIndex > 1.1) parts.push('ads cost more here')
  if (r.weight < 0.9) parts.push('a smaller test while the market is new to you')
  if (parts.length === 0) return 'Balanced fit and cost'
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Splits cents with the largest-remainder method so the amounts add up exactly. */
function splitCents(totalCents: number, shares: number[]): number[] {
  const raw = shares.map((s) => s * totalCents)
  const floors = raw.map(Math.floor)
  let left = totalCents - floors.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => ({ i, rem: r - floors[i] })).sort((a, b) => b.rem - a.rem)
  for (const { i } of order) {
    if (left <= 0) break
    floors[i] += 1
    left -= 1
  }
  return floors
}

/** A suggestion only: the team can change any amount. */
export function suggestSplit(totalUsd: number, regions: RegionInput[], minPerRegionUsd = MIN_PER_REGION_USD): SplitResult {
  if (regions.length === 0) throw new Error('Select at least one region')
  if (!(totalUsd > 0)) throw new Error('The budget must be above zero')

  let kept = [...regions]
  let warning: string | null = null
  for (;;) {
    const total = kept.reduce((s, r) => s + score(r), 0)
    const shares = kept.map((r) => score(r) / total)
    if (kept.length === 1) {
      if (totalUsd < minPerRegionUsd) warning = 'This budget is very small. Consider a larger budget for a useful test.'
      break
    }
    if (shares.every((s) => s * totalUsd >= minPerRegionUsd - 1e-9)) break
    const weakest = kept.reduce((min, r) => (score(r) < score(min) ? r : min))
    kept = kept.filter((r) => r !== weakest)
    warning = 'The budget is too small for every region, so we suggest fewer regions.'
  }

  const total = kept.reduce((s, r) => s + score(r), 0)
  const shares = kept.map((r) => score(r) / total)
  const amounts = splitCents(Math.round(totalUsd * 100), shares)
  const sorted = kept
    .map((r, i) => ({ r, share: shares[i], cents: amounts[i] }))
    .sort((a, b) => b.share - a.share)
  const allocations = sorted.map(({ r, share, cents }) => ({
    region: r.name,
    amountUsd: cents / 100,
    share: Math.round(share * 10000) / 10000,
    reason: reasonFor(r),
  }))
  return { allocations, warning }
}
