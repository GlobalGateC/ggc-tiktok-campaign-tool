import { estimateClip, getClip, startClip, type ClipParams, type ClipStatus } from '../ai/higgsfield'
import { generateScript } from '../ai/claude'
import { generateImage, type ImageData } from '../ai/nanoBanana'
import { generateSpeech } from '../ai/speech'
import type { Language, StrategyInput, Topic, VideoScript } from '../ai/types'
import { signedUrl, uploadFile } from '../storage/storage'

/** Everything the pipeline needs from the outside world. Live and stub versions share this shape. */
export interface Providers {
  script(topic: Topic, language: Language, input: StrategyInput): Promise<VideoScript>
  image(prompt: string, reference?: ImageData): Promise<ImageData>
  /** Estimated price of one picture in US dollars (kept on the high side). */
  imageUsd: number
  /** Reads one scene's narration aloud and returns a WAV file. */
  speech(text: string, language: Language): Promise<Uint8Array>
  /** Estimated price of one narration line in US dollars (kept on the high side). */
  speechUsd: number
  /** Stores the picture and returns a link Higgsfield can open. */
  publicUrl(filePath: string, image: ImageData): Promise<string>
  estimateClip(p: ClipParams): Promise<number>
  startClip(p: ClipParams): Promise<{ requestId: string }>
  getClip(requestId: string): Promise<ClipStatus>
  fetchClip(url: string): Promise<Uint8Array>
  sleep(ms: number): Promise<void>
}

export function liveProviders(): Providers {
  return {
    script: (topic, language, input) => generateScript(topic, language, input),
    image: (prompt, reference) => generateImage(prompt, { reference }),
    imageUsd: 0.113,
    speech: (text) => generateSpeech(text),
    speechUsd: 0.02,
    publicUrl: async (filePath, image) => {
      await uploadFile('videos', filePath, image.bytes, image.mimeType)
      return signedUrl('videos', filePath, 3600)
    },
    estimateClip: (p) => estimateClip(p),
    startClip: (p) => startClip(p),
    getClip: (id) => getClip(id),
    fetchClip: async (url) => {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`Could not download the finished clip (HTTP ${response.status})`)
      return new Uint8Array(await response.arrayBuffer())
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
}
