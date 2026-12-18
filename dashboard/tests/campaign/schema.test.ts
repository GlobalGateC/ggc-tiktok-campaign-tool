import { describe, expect, test } from 'vitest'
import { campaignInput } from '@/lib/campaign/schema'

const valid = { name: 'Tariff news', type: 'tariff news', countries: ['United States'], budgetUsd: 200, objective: 'leads', audience: 'small importers', languages: ['en', 'es'] }

describe('campaignInput', () => {
  test('accepts a valid campaign and trims the name', () => {
    const r = campaignInput.safeParse({ ...valid, name: '  Tariff news  ' })
    expect(r.success).toBe(true)
    expect(r.success && r.data.name).toBe('Tariff news')
  })
  test('rejects an empty name', () => {
    expect(campaignInput.safeParse({ ...valid, name: '   ' }).success).toBe(false)
  })
  test('rejects zero countries', () => {
    expect(campaignInput.safeParse({ ...valid, countries: [] }).success).toBe(false)
  })
  test('rejects a language other than English or Spanish', () => {
    expect(campaignInput.safeParse({ ...valid, languages: ['en', 'fr'] }).success).toBe(false)
  })
  test('rejects no languages', () => {
    expect(campaignInput.safeParse({ ...valid, languages: [] }).success).toBe(false)
  })
  test('rejects a budget that is zero or negative', () => {
    expect(campaignInput.safeParse({ ...valid, budgetUsd: 0 }).success).toBe(false)
    expect(campaignInput.safeParse({ ...valid, budgetUsd: -5 }).success).toBe(false)
  })
  test('people in the videos defaults to balanced and accepts the four choices only', () => {
    const r = campaignInput.safeParse(valid)
    expect(r.success && r.data.peopleMix).toBe('balanced')
    expect(campaignInput.safeParse({ ...valid, peopleMix: 'none' }).success).toBe(true)
    expect(campaignInput.safeParse({ ...valid, peopleMix: 'everyone' }).success).toBe(false)
  })
  test('rejects an unknown goal', () => {
    expect(campaignInput.safeParse({ ...valid, objective: 'fame' }).success).toBe(false)
  })
  test('reads a budget typed in a form as text', () => {
    const r = campaignInput.safeParse({ ...valid, budgetUsd: '250.50' })
    expect(r.success && r.data.budgetUsd).toBe(250.5)
  })
})
