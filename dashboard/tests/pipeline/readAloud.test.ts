import { describe, expect, test } from 'vitest'
import { pcmToWav, wavDurationSec } from '@/lib/media/wav'
import { readScenesAloud } from '@/lib/pipeline/readAloud'

const RATE = 24000
const tone = (sec: number) => Int16Array.from({ length: Math.round(sec * RATE) }, (_, i) => Math.round(8000 * Math.sin((2 * Math.PI * 220 * i) / RATE)))
const quiet = (sec: number) => new Int16Array(Math.round(sec * RATE))
const wavOf = (...parts: Int16Array[]) => {
  const all = new Int16Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) (all.set(p, at), (at += p.length))
  return pcmToWav(new Uint8Array(all.buffer), RATE)
}

const LINES = ['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc'] // 10 characters each: breaks expected at one third and two thirds
const WITH_PAUSES = wavOf(tone(3), quiet(0.4), tone(3), quiet(0.4), tone(3))

describe('readScenesAloud', () => {
  test('one voice call for all the lines, cut into one piece per line', async () => {
    const asked: string[] = []
    const r = await readScenesAloud(async (text) => (asked.push(text), WITH_PAUSES), LINES, 'es')
    expect(asked).toEqual(['aaaaaaaaaa bbbbbbbbbb cccccccccc'])
    expect(r.calls).toBe(1)
    expect(r.wavs).toHaveLength(3)
    expect(wavDurationSec(r.wavs[0])).toBeGreaterThan(2.9)
  })

  test('falls back to one call per line when the recording has no usable pauses', async () => {
    const asked: string[] = []
    const r = await readScenesAloud(async (text) => (asked.push(text), wavOf(tone(9))), LINES, 'es')
    expect(asked).toEqual(['aaaaaaaaaa bbbbbbbbbb cccccccccc', 'aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc'])
    expect(r.calls).toBe(4)
    expect(r.wavs).toHaveLength(3)
  })

  test('falls back to one call per line when the whole-script call fails', async () => {
    let n = 0
    const r = await readScenesAloud(async () => {
      if (n++ === 0) throw new Error('voice service busy')
      return wavOf(tone(2))
    }, LINES, 'es')
    expect(r.calls).toBe(4)
    expect(r.wavs).toHaveLength(3)
  })

  test('a single line is read in one call and not cut', async () => {
    const r = await readScenesAloud(async () => wavOf(tone(2)), ['only one'], 'en')
    expect(r.calls).toBe(1)
    expect(r.wavs).toHaveLength(1)
  })
})
