import { splitAtPauses } from '../media/voiceSplit'
import type { Language } from '../ai/types'

/**
 * Reads the narration lines of one video aloud. The whole script goes to the voice in ONE call, so it is one
 * steady speaker at a natural pace, and the recording is cut into one piece per scene at the pauses.
 * If it cannot be cut cleanly (or the call fails), each line is read separately as before.
 * `calls` is how many voice calls were made, for the spending record.
 */
export async function readScenesAloud(
  speak: (text: string, language: Language) => Promise<Uint8Array>,
  lines: string[],
  language: Language,
): Promise<{ wavs: Uint8Array[]; calls: number }> {
  let calls = 0
  const call = async (text: string) => (calls++, speak(text, language))

  try {
    const whole = await call(lines.join(' '))
    const pieces = splitAtPauses(whole, lines.map((l) => l.replace(/\s/g, '').length))
    if (pieces && pieces.length === lines.length) return { wavs: pieces, calls }
  } catch {
    // fall through to reading line by line
  }
  const wavs = await Promise.all(lines.map((l) => call(l)))
  return { wavs, calls }
}
