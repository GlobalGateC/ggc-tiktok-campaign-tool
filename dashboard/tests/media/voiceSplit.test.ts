import { describe, expect, test } from 'vitest'
import { pcmToWav, wavDurationSec } from '@/lib/media/wav'
import { splitAtPauses } from '@/lib/media/voiceSplit'

const RATE = 24000
const tone = (sec: number) => Int16Array.from({ length: Math.round(sec * RATE) }, (_, i) => Math.round(8000 * Math.sin((2 * Math.PI * 220 * i) / RATE)))
const quiet = (sec: number) => new Int16Array(Math.round(sec * RATE))
const wavOf = (...parts: Int16Array[]) => {
  const all = new Int16Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) (all.set(p, at), (at += p.length))
  return pcmToWav(new Uint8Array(all.buffer), RATE)
}

// Six lines whose length in characters follows their spoken length: 3.5, 3.0, 3.8, 3.3, 2.8, 3.4 seconds.
const SECONDS = [3.5, 3.0, 3.8, 3.3, 2.8, 3.4]
const CHARS = SECONDS.map((s) => Math.round(s * 17))

/** Speech with a real 0.4 s pause between lines. A line may also hold a short inner pause (a comma). */
function speech(innerPauseInLine?: number) {
  const parts: Int16Array[] = []
  SECONDS.forEach((s, i) => {
    if (i === innerPauseInLine) parts.push(tone(s / 2), quiet(0.25), tone(s / 2))
    else parts.push(tone(s))
    if (i < SECONDS.length - 1) parts.push(quiet(0.4))
  })
  return wavOf(...parts)
}

describe('splitAtPauses', () => {
  test('cuts six lines at the pauses between them', () => {
    const pieces = splitAtPauses(speech(), CHARS)!
    expect(pieces).toHaveLength(6)
    pieces.forEach((p, i) => {
      // Each piece holds its line, plus at most half of the pause on each side.
      expect(wavDurationSec(p)).toBeGreaterThan(SECONDS[i] - 0.1)
      expect(wavDurationSec(p)).toBeLessThan(SECONDS[i] + 0.45)
    })
  })

  test('the pieces together are as long as the whole recording', () => {
    const whole = speech()
    const total = splitAtPauses(whole, CHARS)!.reduce((sum, p) => sum + wavDurationSec(p), 0)
    expect(Math.abs(total - wavDurationSec(whole))).toBeLessThan(0.05)
  })

  test('a comma pause inside a line is not mistaken for the break between lines', () => {
    const pieces = splitAtPauses(speech(2), CHARS)!
    expect(pieces).toHaveLength(6)
    expect(wavDurationSec(pieces[2])).toBeGreaterThan(SECONDS[2] + 0.2 - 0.1) // the whole third line, inner pause included
    expect(wavDurationSec(pieces[2])).toBeLessThan(SECONDS[2] + 0.25 + 0.45)
  })

  test('gives up (null) when there is no pause near a break', () => {
    expect(splitAtPauses(wavOf(tone(20)), CHARS)).toBeNull()
  })

  test('gives up (null) when the only pause is far from where the break should be', () => {
    expect(splitAtPauses(wavOf(tone(1), quiet(0.4), tone(19)), CHARS)).toBeNull()
  })

  test('one line needs no cutting', () => {
    const whole = wavOf(tone(3))
    expect(splitAtPauses(whole, [40])).toEqual([whole])
  })

  test('gives up (null) on audio that is not a WAV file', () => {
    expect(splitAtPauses(new Uint8Array([1, 2, 3]), CHARS)).toBeNull()
  })
})
