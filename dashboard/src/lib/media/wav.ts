/** Wraps raw 16-bit mono audio in a WAV header. */
export function pcmToWav(pcm: Uint8Array, sampleRate = 24000): Uint8Array {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(1, 22) // mono
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return new Uint8Array(Buffer.concat([header, Buffer.from(pcm)]))
}

/** Length in seconds of a WAV file, read from its header. */
export function wavDurationSec(wav: Uint8Array): number {
  const b = Buffer.from(wav)
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Not a WAV file')
  let offset = 12
  let byteRate = 0
  while (offset + 8 <= b.length) {
    const id = b.toString('ascii', offset, offset + 4)
    const size = b.readUInt32LE(offset + 4)
    if (id === 'fmt ') byteRate = b.readUInt32LE(offset + 16)
    if (id === 'data') {
      if (byteRate === 0) throw new Error('Not a valid WAV file (no format block)')
      return Math.min(size, b.length - offset - 8) / byteRate
    }
    offset += 8 + size + (size % 2)
  }
  throw new Error('Not a valid WAV file (no audio data)')
}

/**
 * How much to speed a voice-over up so it fits its scene. 1 when it already fits. Capped so the voice still
 * sounds natural: anything longer than the cap allows will run a little past the scene and be cut at the video end.
 */
export function narrationTempo(durationSec: number, windowSec: number, maxTempo = 1.3): number {
  if (durationSec <= windowSec) return 1
  return Math.min(maxTempo, durationSec / windowSec)
}
