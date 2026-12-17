import type { ImageData } from '../ai/nanoBanana'
import type { JobState } from '../jobs/runner'
import type { Providers } from '../pipeline/providers'
import { buildPicturePrompt } from '../pipeline/style'

type Store = { put(path: string, bytes: Uint8Array, mime: string): Promise<void>; get(path: string): Promise<Uint8Array> }

const extensionOf = (mime: string) => (mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'bin')

/**
 * Makes one new picture for a scene from its current description. Scenes after the first use picture 1
 * as the reference, as in the first run, so the person and style stay the same.
 */
export async function makeNewPicture(
  deps: { providers: Pick<Providers, 'image' | 'imageUsd'>; store: Store },
  args: { jobId: string; state: JobState; index: number },
): Promise<{ picture: { path: string; mime: string }; usd: number }> {
  const { providers, store } = deps
  const { jobId, state, index } = args
  const script = Object.values(state.scripts ?? {})[0]
  const visual = (state.scripts?.en ?? script)?.scenes[index]?.visual
  if (!visual) throw new Error('This scene has no description')
  let reference: ImageData | undefined
  if (index > 0 && state.pictures?.[0]) reference = { bytes: await store.get(state.pictures[0].path), mimeType: state.pictures[0].mime }
  const intro = index > 0 ? 'Same person and style as the reference image. ' : ''
  const image = await providers.image(buildPicturePrompt(visual, intro), reference)
  const path = `jobs/${jobId}/picture-${index + 1}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.${extensionOf(image.mimeType)}`
  await store.put(path, image.bytes, image.mimeType)
  return { picture: { path, mime: image.mimeType }, usd: providers.imageUsd }
}
