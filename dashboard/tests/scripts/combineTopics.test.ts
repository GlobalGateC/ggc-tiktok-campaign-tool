import { describe, expect, test } from 'vitest'
import { CombineError, combineTopics } from '@/lib/scripts/combineTopics'

const t = (title: string, n: number) => ({ title, angle: `Angle ${n}.`, why_now: `Why ${n}.` })

describe('combineTopics', () => {
  test('joins two ideas, keeping the English and Spanish halves together', () => {
    const out = combineTopics([t('Tariffs / Aranceles', 1), t('FDA / La FDA', 2)])
    expect(out.title).toBe('Tariffs + FDA / Aranceles + La FDA')
    expect(out.angle).toBe('One video that brings these ideas together as one story. 1) Tariffs: Angle 1. 2) FDA: Angle 2.')
    expect(out.why_now).toBe('Why 1. Why 2.')
  })

  test('joins whole titles when one has no Spanish half', () => {
    expect(combineTopics([t('Tariffs / Aranceles', 1), t('FDA', 2), t('Ports', 3)]).title).toBe('Tariffs / Aranceles + FDA + Ports')
  })

  test('refuses one idea or more than three', () => {
    expect(() => combineTopics([t('A', 1)])).toThrow(CombineError)
    expect(() => combineTopics([1, 2, 3, 4].map((n) => t('A', n)))).toThrow(CombineError)
  })
})
