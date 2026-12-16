/** Checks a paid step against the spending cap. Anything not a real number is blocked, never guessed. */
export function checkSpend(spentUsd: number, capUsd: number, nextCostUsd: number): 'ok' | 'blocked' {
  if (![spentUsd, capUsd, nextCostUsd].every(Number.isFinite)) return 'blocked'
  // Rounded to a tenth of a cent so 147.35 + 2.65 is exactly the cap, not a float rounding accident.
  const total = Math.round((spentUsd + nextCostUsd) * 1000) / 1000
  return total <= capUsd ? 'ok' : 'blocked'
}
