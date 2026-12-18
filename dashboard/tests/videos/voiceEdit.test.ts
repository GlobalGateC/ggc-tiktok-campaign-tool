import { describe, expect, test } from 'vitest'
import type { VideoScript } from '@/lib/ai/types'
import type { JobState } from '@/lib/jobs/runner'
import { canRemakeVoice, planRenderRetry, planVoiceRemake, validateVoiceEdit, voiceWordLimit, VoiceEditError } from '@/lib/videos/voiceEdit'

const script = (language: 'en' | 'es', n = 6): VideoScript => ({
  language, hook: 'h', caption: 'cap', hashtags: ['#a'],
  scenes: Array.from({ length: n }, (_, i) => ({ narration: `${language} line ${i + 1}`, visual: `visual ${i + 1}` })),
})
const lines = (words: number, n = 6) => Array.from({ length: n }, () => Array.from({ length: words }, () => 'word').join(' '))
const doneClips = (n = 6) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, status: 'done' as const, path: `jobs/j/clip-${i + 1}.mp4`, usd: 1.3 }))

describe('voiceWordLimit', () => {
  test('is two words over what the script writer is asked for', () => {
    expect(voiceWordLimit('en')).toBe(14)
    expect(voiceWordLimit('es')).toBe(12)
  })
})

describe('validateVoiceEdit', () => {
  test('trims the lines and keeps them in order', () => {
    expect(validateVoiceEdit(script('en'), ['  one ', 'two', 'three', 'four', 'five', 'six'], 'en')).toEqual(['one', 'two', 'three', 'four', 'five', 'six'])
  })

  test('lines exactly at the limit are accepted', () => {
    expect(() => validateVoiceEdit(script('en'), lines(14), 'en')).not.toThrow()
    expect(() => validateVoiceEdit(script('es'), lines(12), 'es')).not.toThrow()
  })

  test('a line over the limit is refused, naming the scene and the limit', () => {
    const edit = lines(5)
    edit[2] = lines(15, 1)[0]
    expect(() => validateVoiceEdit(script('en'), edit, 'en')).toThrow(/Scene 3 is too long.*14/)
    const es = lines(5)
    es[0] = lines(13, 1)[0]
    expect(() => validateVoiceEdit(script('es'), es, 'es')).toThrow(/Scene 1 is too long.*12/)
  })

  test('an empty line is refused', () => {
    const edit = lines(5)
    edit[4] = '   '
    expect(() => validateVoiceEdit(script('en'), edit, 'en')).toThrow(/Scene 5 needs something to say/)
  })

  test('the number of scenes cannot change', () => {
    expect(() => validateVoiceEdit(script('en'), lines(5, 5), 'en')).toThrow(VoiceEditError)
    expect(() => validateVoiceEdit(script('en'), lines(5, 7), 'en')).toThrow(/number of scenes/)
  })
})

describe('canRemakeVoice', () => {
  test('true when every clip is made and stored', () => {
    expect(canRemakeVoice({ clips: doneClips() })).toBe(true)
  })
  test('false with no clips, a missing file link, or a clip that is not done', () => {
    expect(canRemakeVoice({})).toBe(false)
    expect(canRemakeVoice({ clips: [] })).toBe(false)
    expect(canRemakeVoice({ clips: [{ ...doneClips()[0], path: undefined }] })).toBe(false)
    expect(canRemakeVoice({ clips: [{ ...doneClips()[0], status: 'started' }] })).toBe(false)
  })
})

describe('planVoiceRemake', () => {
  const state: JobState = { scripts: { en: script('en'), es: script('es') }, clips: doneClips(), pictures: [{ path: 'p1', mime: 'image/jpeg' }] }

  test('changes the lines of that language only and asks for that language to be rendered again', () => {
    const next = planVoiceRemake(state, 'es', ['a', 'b', 'c', 'd', 'e', 'f'])
    expect(next.scripts!.es!.scenes.map((s) => s.narration)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(next.scripts!.es!.scenes[0].visual).toBe('visual 1')
    expect(next.scripts!.es!.caption).toBe('cap')
    expect(next.scripts!.en).toEqual(state.scripts!.en)
    expect(next.renderOnly).toEqual(['es'])
  })

  test('keeps the clips and pictures, and does not change the state it was given', () => {
    const before = structuredClone(state)
    const next = planVoiceRemake(state, 'en', ['a', 'b', 'c', 'd', 'e', 'f'])
    expect(next.clips).toEqual(state.clips)
    expect(next.pictures).toEqual(state.pictures)
    expect(state).toEqual(before)
  })
})

describe('planRenderRetry', () => {
  test('renders the named languages again from the stored clips, changing nothing else', () => {
    const state: JobState = { scripts: { en: script('en') }, clips: doneClips() }
    expect(planRenderRetry(state, ['en'])).toEqual({ ...state, renderOnly: ['en'] })
  })
})
