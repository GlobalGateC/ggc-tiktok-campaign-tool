import { getServerEnv } from '../env'
import { pcmToWav } from '../media/wav'

export const SPEECH_MODEL = 'gemini-3.8-flash-tts'
/** A calm, clear voice. Tried in English and Spanish; change it here to change every video. */
export const DEFAULT_VOICE = 'Kore'
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${SPEECH_MODEL}:generateContent`

export type SpeechOptions = {
  voice?: string
  fetchImpl?: typeof fetch
  /** Defaults to GOOGLE_AI_API_KEY from the environment. */
  apiKey?: string
}

/** Thrown when Google refuses or returns no audio. Carries the HTTP status and Google's status text, never the key. */
export class SpeechError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly googleStatus?: string,
  ) {
    super(message)
    this.name = 'SpeechError'
  }
}

type GeminiResponse = {
  error?: { status?: string; message?: string }
  promptFeedback?: { blockReason?: string }
  candidates?: { finishReason?: string; content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[]
}

/**
 * Reads the text aloud and returns a WAV file. Only the script text is sent: this model reads everything it is
 * given aloud (an instruction such as "say this warmly" would be spoken), so the voice itself sets the tone.
 */
export async function generateSpeech(text: string, opts: SpeechOptions = {}): Promise<Uint8Array> {
  if (text.trim() === '') throw new SpeechError('Cannot read empty text aloud', 0)
  const apiKey = opts.apiKey ?? getServerEnv().googleKey
  const doFetch = opts.fetchImpl ?? fetch

  const response = await doFetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice ?? DEFAULT_VOICE } } },
      },
    }),
  })
  const body = (await response.json().catch(() => ({}))) as GeminiResponse

  if (!response.ok) {
    const status = body.error?.status
    throw new SpeechError(
      `Google voice request failed (HTTP ${response.status}${status ? `, ${status}` : ''}): ${body.error?.message ?? 'no details'}`,
      response.status,
      status,
    )
  }
  if (body.promptFeedback?.blockReason) throw new SpeechError(`Google blocked the voice request (${body.promptFeedback.blockReason})`, response.status)
  const inline = body.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData
  if (!inline) {
    const reason = body.candidates?.[0]?.finishReason
    throw new SpeechError(`Google returned no audio${reason ? ` (${reason})` : ''}`, response.status)
  }
  const bytes = new Uint8Array(Buffer.from(inline.data, 'base64'))
  if (/wav/i.test(inline.mimeType)) return bytes
  const rate = /rate=(\d+)/i.exec(inline.mimeType)?.[1]
  return pcmToWav(bytes, rate ? Number(rate) : 24000)
}
