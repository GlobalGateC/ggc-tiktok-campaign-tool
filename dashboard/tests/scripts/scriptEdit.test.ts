import { describe, expect, test } from 'vitest'
import { applyScriptEdit, MAX_CAPTION_CHARS, MAX_SCENE_WORDS, ScriptEditError, wordCount } from '@/lib/scripts/scriptEdit'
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
})
