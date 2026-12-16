export type SubtitleScene = { narration: string; startSec: number; endSec: number }

export type SrtOptions = {
  /** Vertical phone video: about 30 characters per line stays readable at 720 px wide. */
  maxLineChars?: number
}

function timestamp(totalSec: number): string {
  const totalMs = Math.round(totalSec * 1000)
  const ms = totalMs % 1000
  const s = Math.floor(totalMs / 1000) % 60
  const m = Math.floor(totalMs / 60000) % 60
  const h = Math.floor(totalMs / 3600000)
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`
}

/** Wraps at word boundaries. A word longer than the limit stays whole on its own line. */
function wrap(text: string, max: number): string[] {
  const lines: string[] = []
  let current = ''
  // "EE. UU." (Spanish for USA) is one unit and must not be split across lines.
  const words = text.trim().split(/\s+/).reduce<string[]>((acc, word) => {
    if (/^UU\.?[,;:]?$/i.test(word) && /^EE\.$/i.test(acc[acc.length - 1] ?? '')) acc[acc.length - 1] += ` ${word}`
    else acc.push(word)
    return acc
  }, [])
  for (const word of words) {
    if (current === '') current = word
    else if (current.length + 1 + word.length <= max) current += ` ${word}`
    else {
      lines.push(current)
      current = word
    }
  }
  if (current !== '') lines.push(current)
  return lines
}

export function buildSrt(scenes: SubtitleScene[], opts: SrtOptions = {}): string {
  const max = opts.maxLineChars ?? 30
  const cues: string[] = []
  for (const scene of scenes) {
    if (scene.narration.trim() === '') continue
    const lines = wrap(scene.narration, max)
    cues.push(`${cues.length + 1}\n${timestamp(scene.startSec)} --> ${timestamp(scene.endSec)}\n${lines.join('\n')}`)
  }
  return cues.join('\n\n') + '\n'
}
