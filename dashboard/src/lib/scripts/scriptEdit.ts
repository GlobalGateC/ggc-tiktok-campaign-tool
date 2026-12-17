import type { VideoScript } from '../ai/types'

export const MAX_SCENE_WORDS = 40
export const MAX_CAPTION_CHARS = 2200

export class ScriptEditError extends Error {}

export function wordCount(text: string): number {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

/** Applies the client's edits to a script. Only the spoken lines and the caption can change. */
export function applyScriptEdit(script: VideoScript, edit: { narrations: string[]; caption: string }): VideoScript {
  if (edit.narrations.length !== script.scenes.length) throw new ScriptEditError('The number of scenes cannot change.')
  const lines = edit.narrations.map((n) => n.trim())
  lines.forEach((line, i) => {
    if (!line) throw new ScriptEditError(`Scene ${i + 1} needs something to say.`)
    if (wordCount(line) > MAX_SCENE_WORDS) throw new ScriptEditError(`Scene ${i + 1} is too long. Keep it under ${MAX_SCENE_WORDS} words, about 12 fits a 5 second scene.`)
  })
  const caption = edit.caption.trim()
  if (!caption) throw new ScriptEditError('The caption cannot be empty.')
  if (caption.length > MAX_CAPTION_CHARS) throw new ScriptEditError(`The caption is too long. Keep it under ${MAX_CAPTION_CHARS} characters.`)
  return { ...script, caption, scenes: script.scenes.map((s, i) => ({ ...s, narration: lines[i] })) }
}
