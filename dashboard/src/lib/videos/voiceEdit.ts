import type { Language, VideoScript } from '../ai/types'
import { MAX_NARRATION_WORDS } from '../ai/prompts'
import type { JobState } from '../jobs/runner'
import { wordCount } from '../scripts/scriptEdit'

export class VoiceEditError extends Error {}

/** A reviewer may go two words past what the script writer is asked for, the same slack the writer gets. Longer lines overrun their 5 second scene. */
export const voiceWordLimit = (language: Language) => MAX_NARRATION_WORDS[language] + 2

/** Checks the edited spoken lines of one video and returns them trimmed. Only the words can change, never the number of scenes. */
export function validateVoiceEdit(script: VideoScript, narrations: string[], language: Language): string[] {
  if (narrations.length !== script.scenes.length) throw new VoiceEditError('The number of scenes cannot change.')
  const limit = voiceWordLimit(language)
  return narrations.map((raw, i) => {
    const line = raw.trim()
    if (!line) throw new VoiceEditError(`Scene ${i + 1} needs something to say.`)
    if (wordCount(line) > limit) throw new VoiceEditError(`Scene ${i + 1} is too long. Keep it to ${limit} words or fewer so it fits its 5 seconds.`)
    return line
  })
}

/** The voice can be made again only while every clip is stored: nothing has to be paid for again. */
export function canRemakeVoice(state: JobState): boolean {
  const clips = state.clips ?? []
  return clips.length > 0 && clips.every((c) => c.status === 'done' && Boolean(c.path))
}

/** The job state for re-making one language's voice-over: new lines for that language, everything else kept. */
export function planVoiceRemake(state: JobState, language: Language, narrations: string[]): JobState {
  const script = state.scripts?.[language]
  if (!script) throw new VoiceEditError('That video has no script to change.')
  const edited: VideoScript = { ...script, scenes: script.scenes.map((s, i) => ({ ...s, narration: narrations[i] })) }
  return { ...state, scripts: { ...state.scripts, [language]: edited }, renderOnly: [language] }
}

/** The job state for making the named languages' videos again from the stored clips (no clip is paid for again). */
export function planRenderRetry(state: JobState, languages: Language[]): JobState {
  return { ...state, renderOnly: languages }
}
