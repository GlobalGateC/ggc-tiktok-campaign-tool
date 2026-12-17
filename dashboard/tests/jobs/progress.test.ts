import { describe, expect, test } from 'vitest'
import { progressNote } from '@/lib/jobs/progress'

describe('progressNote', () => {
  test('says what each step is doing, in plain words', () => {
    expect(progressNote('picture')).toMatch(/pictures/i)
    expect(progressNote('clips')).toMatch(/video clips/i)
    expect(progressNote('render')).toMatch(/voice.*music.*subtitles/i)
  })

  test('an unknown step still gives a calm message', () => {
    expect(progressNote('whatever')).toMatch(/working/i)
  })

  test('steps are numbered out of three', () => {
    expect(progressNote('picture')).toMatch(/^Step 1 of 3/)
    expect(progressNote('clips')).toMatch(/^Step 2 of 3/)
    expect(progressNote('render')).toMatch(/^Step 3 of 3/)
  })
})
