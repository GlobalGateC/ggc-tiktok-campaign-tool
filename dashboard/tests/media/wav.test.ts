import { describe, expect, test } from 'vitest'
import { narrationTempo, pcmToWav, wavDurationSec } from '@/lib/media/wav'

describe('pcmToWav', () => {
  test('wraps raw 16-bit mono audio in a WAV header with the sample rate', () => {
    const pcm = new Uint8Array(48000) // 1 second at 24 kHz, 16-bit
    const wav = pcmToWav(pcm, 24000)
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF')
    expect(new TextDecoder().decode(wav.slice(8, 12))).toBe('WAVE')
    expect(wav.length).toBe(48000 + 44)
    expect(wavDurationSec(wav)).toBeCloseTo(1, 3)
  })
})

describe('wavDurationSec', () => {
  test('reads the length from the header: 2.5 seconds at 24 kHz', () => {
    expect(wavDurationSec(pcmToWav(new Uint8Array(120000), 24000))).toBeCloseTo(2.5, 3)
  })

  test('throws a clear error for something that is not a WAV file', () => {
    expect(() => wavDurationSec(new Uint8Array([1, 2, 3, 4]))).toThrow(/WAV/i)
  })
})

describe('narrationTempo', () => {
  test('speech that fits the scene is not changed', () => {
    expect(narrationTempo(4.2, 5)).toBe(1)
  })
  test('speech a little too long is sped up just enough to fit', () => {
    expect(narrationTempo(5.5, 5)).toBeCloseTo(1.1, 5)
  })
  test('speech far too long is capped so the voice still sounds natural', () => {
    expect(narrationTempo(9, 5)).toBe(1.3)
  })
})
