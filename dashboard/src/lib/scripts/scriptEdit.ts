import type { VideoScript } from '../ai/types'
import { MAX_DESCRIPTION_CHARS } from '../pictures/review'

export const MAX_SCENE_WORDS = 40
export const MAX_CAPTION_CHARS = 2200

export class ScriptEditError extends Error {}

export function wordCount(text: string): number {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

/** Applies the client's edits to a script. Only the spoken lines, what the scenes show and the caption can change. */
export function applyScriptEdit(script: VideoScript, edit: { narrations: string[]; caption: string; visuals?: string[] }): VideoScript {
  if (edit.narrations.length !== script.scenes.length) throw new ScriptEditError('The number of scenes cannot change.')
  const lines = edit.narrations.map((n) => n.trim())
  lines.forEach((line, i) => {
    if (!line) throw new ScriptEditError(`Scene ${i + 1} needs something to say.`)
    if (wordCount(line) > MAX_SCENE_WORDS) throw new ScriptEditError(`Scene ${i + 1} is too long. Keep it under ${MAX_SCENE_WORDS} words, about 12 fits a 5 second scene.`)
  })
  const visuals = script.scenes.map((s, i) => {
    if (!edit.visuals) return s.visual
    const visual = (edit.visuals[i] ?? '').trim()
    if (!visual) throw new ScriptEditError(`Describe what scene ${i + 1} should show.`)
    // The AI may write a longer one itself; only the client's own changes are held to the limit.
    if (visual !== s.visual.trim() && visual.length > MAX_DESCRIPTION_CHARS) throw new ScriptEditError(`The description of scene ${i + 1} is too long. Keep it under ${MAX_DESCRIPTION_CHARS} characters.`)
    return visual
  })
  const caption = edit.caption.trim()
  if (!caption) throw new ScriptEditError('The caption cannot be empty.')
  if (caption.length > MAX_CAPTION_CHARS) throw new ScriptEditError(`The caption is too long. Keep it under ${MAX_CAPTION_CHARS} characters.`)
  return { ...script, caption, scenes: script.scenes.map((s, i) => ({ ...s, narration: lines[i], visual: visuals[i] })) }
}
