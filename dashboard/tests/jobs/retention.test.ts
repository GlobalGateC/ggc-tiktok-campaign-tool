import { describe, expect, test } from 'vitest'
import { filesDue, deleteDate } from '@/lib/jobs/retention'

const NOW = new Date('2027-02-01T12:00:00Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()

describe('filesDue', () => {
  test('a campaign that ended 31 days ago, with 30 days of retention, is deleted', () => {
    expect(filesDue([{ id: 'a', endedAt: daysAgo(31) }], NOW, 30)).toEqual({ deleteIds: ['a'], warnIds: [] })
  })

  test('exactly 30 days is due', () => {
    expect(filesDue([{ id: 'a', endedAt: daysAgo(30) }], NOW, 30).deleteIds).toEqual(['a'])
  })

  test('ended 25 days ago: a warning only, nothing deleted', () => {
    expect(filesDue([{ id: 'a', endedAt: daysAgo(25) }], NOW, 30)).toEqual({ deleteIds: [], warnIds: ['a'] })
  })

  test('the warning starts 7 days before the deletion, not earlier', () => {
    expect(filesDue([{ id: 'a', endedAt: daysAgo(23) }], NOW, 30).warnIds).toEqual(['a'])
    expect(filesDue([{ id: 'a', endedAt: daysAgo(22) }], NOW, 30).warnIds).toEqual([])
  })

  test('a campaign that has not ended is never touched', () => {
    expect(filesDue([{ id: 'a', endedAt: null }], NOW, 30)).toEqual({ deleteIds: [], warnIds: [] })
  })

  test('a longer retention moves both lines', () => {
    const c = [{ id: 'a', endedAt: daysAgo(31) }, { id: 'b', endedAt: daysAgo(55) }]
    expect(filesDue(c, NOW, 60)).toEqual({ deleteIds: [], warnIds: ['b'] })
  })

  test('an unreadable date or retention deletes nothing', () => {
    expect(filesDue([{ id: 'a', endedAt: 'not a date' }], NOW, 30)).toEqual({ deleteIds: [], warnIds: [] })
    expect(filesDue([{ id: 'a', endedAt: daysAgo(99) }], NOW, Number.NaN)).toEqual({ deleteIds: [], warnIds: [] })
    expect(filesDue([{ id: 'a', endedAt: daysAgo(99) }], NOW, 0)).toEqual({ deleteIds: [], warnIds: [] })
  })
})

describe('deleteDate', () => {
  test('is the end date plus the retention days', () => {
    expect(deleteDate('2027-01-02T12:00:00Z', 30).toISOString()).toBe('2027-02-01T12:00:00.000Z')
  })
})
