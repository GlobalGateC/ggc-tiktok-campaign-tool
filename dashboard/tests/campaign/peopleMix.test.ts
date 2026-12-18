import { describe, expect, test } from 'vitest'
import { DEFAULT_PEOPLE_MIX, PEOPLE_MIXES, parsePeopleMix, peopleSceneCount } from '@/lib/campaign/peopleMix'
import { SCENE_COUNT } from '@/lib/pipeline/length'

describe('peopleSceneCount', () => {
  test('gives 0, 2, 3 and 4 scenes with people out of 6', () => {
    expect(peopleSceneCount('none', 6)).toBe(0)
    expect(peopleSceneCount('some', 6)).toBe(2)
    expect(peopleSceneCount('balanced', 6)).toBe(3)
    expect(peopleSceneCount('mostly', 6)).toBe(4)
  })
  test('never goes below 0 or above the scene count, whatever the length', () => {
    for (const mix of PEOPLE_MIXES) {
      for (const n of [1, 3, 6, 9]) {
        const k = peopleSceneCount(mix, n)
        expect(k).toBeGreaterThanOrEqual(0)
        expect(k).toBeLessThanOrEqual(n)
      }
    }
  })
  test('uses the real scene count by default', () => {
    expect(peopleSceneCount('balanced')).toBe(Math.round(SCENE_COUNT / 2))
  })
})

describe('parsePeopleMix', () => {
  test('accepts the four choices', () => {
    for (const mix of PEOPLE_MIXES) expect(parsePeopleMix(mix)).toBe(mix)
  })
  test('falls back to balanced for missing or unknown values', () => {
    expect(DEFAULT_PEOPLE_MIX).toBe('balanced')
    expect(parsePeopleMix(undefined)).toBe('balanced')
    expect(parsePeopleMix(null)).toBe('balanced')
    expect(parsePeopleMix('everyone')).toBe('balanced')
  })
})
