import { describe, expect, test } from 'vitest'
import { applyScriptEdit, MAX_CAPTION_CHARS, MAX_SCENE_WORDS, ScriptEditError, wordCount } from '@/lib/scripts/scriptEdit'
import { MAX_DESCRIPTION_CHARS } from '@/lib/pictures/review'
import type { VideoScript } from '@/lib/ai/types'

const script: VideoScript = {
  language: 'en',
  hook: 'Hook',
  scenes: [
    { narration: 'One', visual: 'Visual one' },
    { narration: 'Two', visual: 'Visual two' },
    { narration: 'Three', visual: 'Visual three' },
  ],
  caption: 'Old caption',
  hashtags: ['#a'],
}

describe('wordCount', () => {
  test('counts words and ignores extra spaces', () => {
    expect(wordCount('  one   two three ')).toBe(3)
    expect(wordCount('')).toBe(0)
  })
})

describe('applyScriptEdit', () => {
  test('replaces narration and caption (trimmed) and keeps visuals, hook and hashtags', () => {
    const out = applyScriptEdit(script, { narrations: [' A ', 'B', 'C'], caption: ' New caption ' })
    expect(out.scenes.map((s) => s.narration)).toEqual(['A', 'B', 'C'])
    expect(out.scenes.map((s) => s.visual)).toEqual(['Visual one', 'Visual two', 'Visual three'])
    expect(out.caption).toBe('New caption')
    expect(out.hook).toBe('Hook')
    expect(out.hashtags).toEqual(['#a'])
  })

  test('does not change the original', () => {
    applyScriptEdit(script, { narrations: ['A', 'B', 'C'], caption: 'x' })
    expect(script.scenes[0].narration).toBe('One')
  })

  test('refuses an empty line', () => {
    expect(() => applyScriptEdit(script, { narrations: ['A', '  ', 'C'], caption: 'x' })).toThrow(ScriptEditError)
    expect(() => applyScriptEdit(script, { narrations: ['A', '  ', 'C'], caption: 'x' })).toThrow(/scene 2/i)
  })

  test('refuses a different number of scenes', () => {
    expect(() => applyScriptEdit(script, { narrations: ['A', 'B'], caption: 'x' })).toThrow(ScriptEditError)
  })

  test('refuses a line that is too long for a 5 second scene', () => {
    const long = Array(MAX_SCENE_WORDS + 1).fill('word').join(' ')
    expect(() => applyScriptEdit(script, { narrations: [long, 'B', 'C'], caption: 'x' })).toThrow(/too long/i)
  })

  test('refuses an empty or very long caption', () => {
    expect(() => applyScriptEdit(script, { narrations: ['A', 'B', 'C'], caption: ' ' })).toThrow(/caption/i)
    expect(() => applyScriptEdit(script, { narrations: ['A', 'B', 'C'], caption: 'x'.repeat(MAX_CAPTION_CHARS + 1) })).toThrow(/caption/i)
  })

  const lines = { narrations: ['A', 'B', 'C'], caption: 'x' }

  test('replaces what each scene shows, trimmed', () => {
    const out = applyScriptEdit(script, { ...lines, visuals: [' A port ', 'An office', 'A truck'] })
    expect(out.scenes.map((s) => s.visual)).toEqual(['A port', 'An office', 'A truck'])
    expect(script.scenes[0].visual).toBe('Visual one')
  })

  test('refuses an empty or missing description', () => {
    expect(() => applyScriptEdit(script, { ...lines, visuals: ['A', ' ', 'C'] })).toThrow(/scene 2/i)
    expect(() => applyScriptEdit(script, { ...lines, visuals: ['A', 'B'] })).toThrow(ScriptEditError)
  })

  test('refuses a changed description that is too long', () => {
    const long = 'x'.repeat(MAX_DESCRIPTION_CHARS + 1)
    expect(() => applyScriptEdit(script, { ...lines, visuals: ['A', long, 'C'] })).toThrow(/too long/i)
  })

  test('lets a long description from the AI through when it was not changed', () => {
    const long = 'x'.repeat(MAX_DESCRIPTION_CHARS + 1)
    const written = { ...script, scenes: script.scenes.map((s) => ({ ...s, visual: long })) }
    const out = applyScriptEdit(written, { ...lines, visuals: [long, long, long] })
    expect(out.scenes[0].visual).toBe(long)
  })
})
