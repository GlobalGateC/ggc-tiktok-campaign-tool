import { describe, expect, test } from 'vitest'
import { buildSrt } from '@/lib/media/srt'

const scene = (narration: string, startSec: number, endSec: number) => ({ narration, startSec, endSec })

const cuesOf = (srt: string) =>
  srt
    .trim()
    .split(/\n\n+/)
    .map((block) => {
      const [index, time, ...text] = block.split('\n')
      return { index: Number(index), time, text }
    })

describe('buildSrt', () => {
  test('formats timestamps as HH:MM:SS,mmm', () => {
    const cues = cuesOf(buildSrt([scene('Hello', 0, 5)]))
    expect(cues[0].time).toBe('00:00:00,000 --> 00:00:05,000')
  })

  test('handles fractions and hours', () => {
    const cues = cuesOf(buildSrt([scene('A', 1.5, 3661.25)]))
    expect(cues[0].time).toBe('00:00:01,500 --> 01:01:01,250')
  })

  test('three scenes give cues 1 to 3 in order', () => {
    const cues = cuesOf(buildSrt([scene('One', 0, 5), scene('Two', 5, 10), scene('Three', 10, 15)]))
    expect(cues.map((c) => c.index)).toEqual([1, 2, 3])
    expect(cues[1].time).toBe('00:00:05,000 --> 00:00:10,000')
    expect(cues[2].text).toEqual(['Three'])
  })

  test('Spanish text comes back unchanged', () => {
    const text = '¿Qué cambió con los aranceles, señor Núñez?'
    const srt = buildSrt([scene(text, 0, 5)])
    expect(cuesOf(srt)[0].text.join(' ')).toBe(text)
  })

  test('a long narration wraps at word boundaries into lines of at most 30 characters', () => {
    const long = 'Si importas productos a Estados Unidos, revisa tus costos y tus fechas de entrega esta semana.'
    const cues = cuesOf(buildSrt([scene(long, 0, 5)]))
    const lines = cues.flatMap((c) => c.text)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(30)
    expect(lines.join(' ')).toBe(long)
  })

  test('a cue never shows more than two lines: a long narration becomes several cues that share the scene time in order', () => {
    const long = 'A Foreign Trade Zone is a secure area in the U.S. that is treated as outside customs territory.'
    const cues = cuesOf(buildSrt([scene(long, 0, 5)]))
    expect(cues.length).toBeGreaterThan(1)
    for (const c of cues) expect(c.text.length).toBeLessThanOrEqual(2)
    expect(cues.flatMap((c) => c.text).join(' ')).toBe(long)
    const times = cues.map((c) => c.time.split(' --> '))
    expect(times[0][0]).toBe('00:00:00,000')
    expect(times[times.length - 1][1]).toBe('00:00:05,000')
    for (let i = 1; i < times.length; i++) expect(times[i][0]).toBe(times[i - 1][1])
  })

  test('a long narration is split at sentence ends, not in the middle of a phrase, and the parts are balanced', () => {
    const text = 'Rules depend on your product. Tell us what you import. We\'ll show you where to start.'
    const cues = cuesOf(buildSrt([scene(text, 0, 6)]))
    expect(cues.length).toBe(2)
    for (const c of cues) expect(c.text.join(' ')).toMatch(/[.!?]$/)
    const sizes = cues.map((c) => c.text.join(' ').length)
    expect(Math.min(...sizes) / Math.max(...sizes)).toBeGreaterThan(0.4)
  })

  test('with no punctuation to split at, the parts are still about equal', () => {
    const text = 'goods can be stored there and duties are paid only when they leave the zone for the market'
    const cues = cuesOf(buildSrt([scene(text, 0, 6)]))
    expect(cues.length).toBeGreaterThan(1)
    for (const c of cues) expect(c.text.length).toBeLessThanOrEqual(2)
    const sizes = cues.map((c) => c.text.join(' ').length)
    expect(Math.min(...sizes) / Math.max(...sizes)).toBeGreaterThan(0.5)
    expect(cues.flatMap((c) => c.text).join(' ')).toBe(text)
  })

  test('an abbreviation such as "U.S." is not treated as the end of a sentence', () => {
    const text = 'A Foreign Trade Zone is a secure site in the U.S. where goods can be stored.'
    const cues = cuesOf(buildSrt([scene(text, 0, 5)]))
    for (const c of cues.slice(0, -1)) expect(c.text.join(' ')).not.toMatch(/U\.S\.$/)
    expect(cues.flatMap((c) => c.text).join(' ')).toBe(text)
  })

  test('the two lines of a caption are balanced: no line with a single dangling word', () => {
    const text = 'A Foreign Trade Zone is a secure site in the U.S. where goods can be stored.'
    for (const c of cuesOf(buildSrt([scene(text, 0, 5)]))) {
      if (c.text.length === 2) expect(Math.min(c.text[0].length, c.text[1].length) / Math.max(c.text[0].length, c.text[1].length)).toBeGreaterThan(0.5)
    }
  })

  test('maxLineChars can be changed', () => {
    const lines = cuesOf(buildSrt([scene('one two three four five six', 0, 5)], { maxLineChars: 10 }))[0].text
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(10)
  })

  test('a single word longer than the limit stays whole on its own line', () => {
    const word = 'Internacionalizacionextraordinaria'
    const lines = cuesOf(buildSrt([scene(`Hola ${word} amigo`, 0, 5)]))[0].text
    expect(lines).toContain(word)
  })

  test('empty narration is skipped and numbering stays contiguous', () => {
    const cues = cuesOf(buildSrt([scene('One', 0, 5), scene('   ', 5, 10), scene('Three', 10, 15)]))
    expect(cues.map((c) => c.index)).toEqual([1, 2])
    expect(cues[1].text).toEqual(['Three'])
  })

  test('ends with a newline and uses only \\n line breaks', () => {
    const srt = buildSrt([scene('Hi', 0, 5)])
    expect(srt.endsWith('\n')).toBe(true)
    expect(srt).not.toContain('\r')
  })

  test('"EE. UU." is never split across two lines', () => {
    const text = 'Las reglas de aranceles de EE. UU. cambian este viernes. Si importas, escucha.'
    const lines = cuesOf(buildSrt([scene(text, 0, 5)])).flatMap((c) => c.text)
    expect(lines.some((l) => l.includes('EE. UU.'))).toBe(true)
    expect(lines.join(' ')).toBe(text)
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(30)
  })
})
