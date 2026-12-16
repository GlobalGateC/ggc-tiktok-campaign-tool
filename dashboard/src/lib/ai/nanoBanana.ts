import { getServerEnv } from '../env'

const MODEL = 'gemini-nano-banana-3'
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`

export type ImageData = { bytes: Uint8Array; mimeType: string }

export type ImageOptions = {
  reference?: ImageData
  fetchImpl?: typeof fetch
  /** Defaults to GOOGLE_AI_API_KEY from the environment. */
  apiKey?: string
}

/** Thrown when Google refuses or returns no image. Carries the HTTP status and Google's status text, never the key. */
export class ImageError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly googleStatus?: string,
  ) {
    super(message)
    this.name = 'ImageError'
  }
}

type GeminiResponse = {
  error?: { status?: string; message?: string }
  promptFeedback?: { blockReason?: string }
  candidates?: { finishReason?: string; content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[]
}

export async function generateImage(prompt: string, opts: ImageOptions = {}): Promise<ImageData> {
  const apiKey = opts.apiKey ?? getServerEnv().googleKey
  const doFetch = opts.fetchImpl ?? fetch

  const parts: Record<string, unknown>[] = [{ text: prompt }]
  if (opts.reference) {
    parts.push({
      inlineData: { mimeType: opts.reference.mimeType, data: Buffer.from(opts.reference.bytes).toString('base64') },
    })
  }

  const response = await doFetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE'] } }),
  })

  const body = (await response.json().catch(() => ({}))) as GeminiResponse

  if (!response.ok) {
    const status = body.error?.status
    throw new ImageError(
      `Google image request failed (HTTP ${response.status}${status ? `, ${status}` : ''}): ${body.error?.message ?? 'no details'}`,
      response.status,
      status,
    )
  }
  if (body.promptFeedback?.blockReason) {
    throw new ImageError(`Google blocked the image prompt (${body.promptFeedback.blockReason})`, response.status)
  }
  const inline = body.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData
  if (!inline) {
    const reason = body.candidates?.[0]?.finishReason
    throw new ImageError(`Google returned no image${reason ? ` (${reason})` : ''}`, response.status)
  }
  return { bytes: new Uint8Array(Buffer.from(inline.data, 'base64')), mimeType: inline.mimeType }
}
