import { pcmToWav } from './wav'

/** A 10 ms stretch of speech counts as quiet below this average level (about -35 dB), and a pause is at least this long. */
const QUIET_LEVEL = 580
const WINDOW_SECONDS = 0.01
const MIN_PAUSE_SECONDS = 0.2
/** A pause is accepted as the break between two lines only if it is within this many seconds of where the break should be. */
const TOLERANCE_SECONDS = 1.2

function readPcm(wav: Uint8Array): { pcm: Int16Array; rate: number } | null {
  const b = Buffer.from(wav)
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') return null
  let rate = 0
  for (let o = 12; o + 8 <= b.length; ) {
    const id = b.toString('ascii', o, o + 4)
    const size = b.readUInt32LE(o + 4)
    if (id === 'fmt ') rate = b.readUInt32LE(o + 12)
    if (id === 'data') {
      if (rate === 0) return null
      const bytes = Math.min(size, b.length - o - 8) & ~1
      return { pcm: new Int16Array(b.buffer.slice(b.byteOffset + o + 8, b.byteOffset + o + 8 + bytes)), rate }
    }
    o += 8 + size + (size % 2)
  }
  return null
}

/** Centres (in seconds) of every pause in the recording, not counting silence at the very start or end. */
function pauseCentres(pcm: Int16Array, rate: number): number[] {
  const win = Math.round(rate * WINDOW_SECONDS)
  const windows = Math.floor(pcm.length / win)
  const quiet: boolean[] = []
  for (let w = 0; w < windows; w++) {
    let sum = 0
    for (let i = w * win; i < (w + 1) * win; i++) sum += pcm[i] * pcm[i]
    quiet.push(Math.sqrt(sum / win) < QUIET_LEVEL)
  }
  const centres: number[] = []
  const minWindows = Math.round(MIN_PAUSE_SECONDS / WINDOW_SECONDS)
  for (let w = 0; w < windows; ) {
    if (!quiet[w]) { w++; continue }
    let end = w
    while (end < windows && quiet[end]) end++
    if (w > 0 && end < windows && end - w >= minWindows) centres.push(((w + end) / 2) * WINDOW_SECONDS)
    w = end
  }
  return centres
}

/**
 * Cuts one recording of several lines read in a row into one piece per line. Each break is the pause nearest to where
 * it should fall by the lines' lengths in characters, because commas and full stops inside a line pause as well.
 * Returns null when any break has no pause close enough, so the caller can read the lines one by one instead.
 */
export function splitAtPauses(wav: Uint8Array, lineChars: number[]): Uint8Array[] | null {
  if (lineChars.length <= 1) return lineChars.length === 1 ? [wav] : null
  const audio = readPcm(wav)
  if (!audio) return null
  const { pcm, rate } = audio
  const total = pcm.length / rate
  const sumChars = lineChars.reduce((a, b) => a + b, 0)
  if (sumChars <= 0) return null

  const pauses = pauseCentres(pcm, rate)
  const cuts: number[] = []
  let covered = 0
  for (let k = 0; k < lineChars.length - 1; k++) {
    covered += lineChars[k]
    const expected = (covered / sumChars) * total
    const previous = cuts.length > 0 ? cuts[cuts.length - 1] : 0
    const near = pauses.filter((p) => p > previous).sort((a, b) => Math.abs(a - expected) - Math.abs(b - expected))[0]
    if (near === undefined || Math.abs(near - expected) > TOLERANCE_SECONDS) return null
    cuts.push(near)
  }

  const edges = [0, ...cuts.map((c) => Math.round(c * rate)), pcm.length]
  return edges.slice(0, -1).map((from, i) => {
    const piece = pcm.slice(from, edges[i + 1])
    return pcmToWav(new Uint8Array(piece.buffer, piece.byteOffset, piece.byteLength), rate)
  })
}
