export type SubtitleScene = { narration: string; startSec: number; endSec: number }

export type SrtOptions = {
  /** Vertical phone video: about 30 characters per line stays readable at 720 px wide. */
  maxLineChars?: number
  /** A cue never shows more than this many lines; a longer narration becomes several cues. Two keeps it light. */
  maxLines?: number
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

/** Splits into words. "EE. UU." (Spanish for USA) is one unit and must not be split across lines. */
function tokenize(text: string): string[] {
  return text.trim().split(/\s+/).reduce<string[]>((acc, word) => {
    if (/^UU\.?[,;:]?$/i.test(word) && /^EE\.$/i.test(acc[acc.length - 1] ?? '')) acc[acc.length - 1] += ` ${word}`
    else acc.push(word)
    return acc
  }, [])
}

/** Wraps at word boundaries. A word longer than the limit stays whole on its own line. Two lines are balanced. */
function wrapWords(words: string[], max: number): string[] {
  const greedy = wrapGreedy(words, max)
  if (greedy.length !== 2) return greedy
  // Two lines: pick the split that makes the longer line as short as possible, so the second is not one dangling word.
  let best = greedy
  let bestLongest = Math.max(greedy[0].length, greedy[1].length)
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ')
    const b = words.slice(i).join(' ')
    const longest = Math.max(a.length, b.length)
    if (a.length <= max && b.length <= max && longest < bestLongest) {
      best = [a, b]
      bestLongest = longest
    }
  }
  return best
}

function wrapGreedy(words: string[], max: number): string[] {
  const lines: string[] = []
  let current = ''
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

// "U.S." and similar abbreviations have a dot inside the word, so they do not end a clause.
const endsClause = (word: string) => /[.!?;:,]$/.test(word) && !/\w\.\w/.test(word)

/**
 * Cuts the words into `parts` pieces of about equal length. A cut prefers the end of a sentence or clause when one is
 * close to the ideal spot, so a caption does not stop in the middle of a phrase.
 */
function cutBalanced(words: string[], parts: number): string[][] {
  const cum: number[] = []
  words.reduce((sum, w, i) => (cum[i] = sum + w.length + 1), 0)
  const total = cum[cum.length - 1]
  const cuts: number[] = []
  let from = 0
  for (let k = 1; k < parts; k++) {
    const target = (total * k) / parts
    const room = total / parts
    const candidates: number[] = []
    for (let i = from; i < words.length - (parts - k); i++) candidates.push(i)
    const near = candidates.filter((i) => endsClause(words[i]) && Math.abs(cum[i] - target) <= room * 0.4)
    const pool = near.length > 0 ? near : candidates
    const best = pool.reduce((a, b) => (Math.abs(cum[b] - target) < Math.abs(cum[a] - target) ? b : a))
    cuts.push(best + 1)
    from = best + 1
  }
  const out: string[][] = []
  let start = 0
  for (const c of [...cuts, words.length]) {
    out.push(words.slice(start, c))
    start = c
  }
  return out
}

/** Groups of lines for one scene: as few cues as possible, each at most `maxLines` lines, balanced in length. */
function groupsFor(text: string, max: number, maxLines: number): string[][] {
  const words = tokenize(text)
  const lines = wrapWords(words, max)
  if (lines.length <= maxLines) return [lines]
  for (let parts = Math.ceil(lines.length / maxLines); parts <= words.length; parts++) {
    const wrapped = cutBalanced(words, parts).map((chunk) => wrapWords(chunk, max))
    if (wrapped.every((l) => l.length <= maxLines)) return wrapped
  }
  return lines.map((l) => [l])
}

export function buildSrt(scenes: SubtitleScene[], opts: SrtOptions = {}): string {
  const max = opts.maxLineChars ?? 30
  const maxLines = Math.max(1, opts.maxLines ?? 2)
  const cues: string[] = []
  for (const scene of scenes) {
    if (scene.narration.trim() === '') continue
    const groups = groupsFor(scene.narration, max, maxLines)
    // Each group gets a share of the scene time in proportion to its length, so the words follow the speech.
    const weights = groups.map((g) => g.join(' ').length)
    const total = weights.reduce((a, b) => a + b, 0)
    let start = scene.startSec
    let used = 0
    groups.forEach((group, i) => {
      used += weights[i]
      const end = i === groups.length - 1 ? scene.endSec : scene.startSec + ((scene.endSec - scene.startSec) * used) / total
      cues.push(`${cues.length + 1}\n${timestamp(start)} --> ${timestamp(end)}\n${group.join('\n')}`)
      start = end
    })
  }
  return cues.join('\n\n') + '\n'
}
