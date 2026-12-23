import type { JobState } from '../jobs/runner'

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024
export const MAX_DESCRIPTION_CHARS = 600

export class PictureReviewError extends Error {}

type Picture = { path: string; mime: string }

/** The scene number must be a whole number inside the pictures. Call this before using it in a file name. */
export function assertScene(state: JobState, index: unknown): number {
  if (typeof index !== 'number') throw new PictureReviewError('That scene does not exist.')
  checkIndex(state, index)
  return index
}

function checkIndex(state: JobState, index: number): Picture[] {
  const pictures = state.pictures ?? []
  if (!Number.isInteger(index) || index < 0 || index >= pictures.length) throw new PictureReviewError('That scene does not exist.')
  return pictures
}

const approvals = (state: JobState, count: number) => Array.from({ length: count }, (_, i) => state.pictureApproved?.[i] ?? false)

/** A clip is made from one picture, so changing the picture means that clip has to be made again. */
const clipsWithout = (state: JobState, index: number) =>
  state.clips && { clips: state.clips.map((c, i) => (i === index ? { key: crypto.randomUUID(), status: 'pending' as const } : c)) }

/** Puts a new picture in a scene. The old one goes to the history, and the scene must be approved again. */
export function replacePicture(state: JobState, index: number, picture: Picture): JobState {
  const pictures = checkIndex(state, index)
  const history = pictures.map((_, i) => [...(state.pictureHistory?.[i] ?? [])])
  history[index].push(pictures[index])
  const approved = approvals(state, pictures.length)
  approved[index] = false
  return { ...state, pictures: pictures.map((p, i) => (i === index ? picture : p)), pictureHistory: history, pictureApproved: approved, ...clipsWithout(state, index) }
}

/** Goes back to the picture this scene had before. */
export function restorePicture(state: JobState, index: number): JobState {
  const pictures = checkIndex(state, index)
  const history = pictures.map((_, i) => [...(state.pictureHistory?.[i] ?? [])])
  const previous = history[index].pop()
  if (!previous) throw new PictureReviewError('There is no earlier picture for this scene.')
  const approved = approvals(state, pictures.length)
  approved[index] = false
  return { ...state, pictures: pictures.map((p, i) => (i === index ? previous : p)), pictureHistory: history, pictureApproved: approved, ...clipsWithout(state, index) }
}

export function setApproved(state: JobState, index: number, value: boolean): JobState {
  const pictures = checkIndex(state, index)
  const approved = approvals(state, pictures.length)
  approved[index] = value
  return { ...state, pictureApproved: approved }
}

export function approveAll(state: JobState): JobState {
  return { ...state, pictureApproved: (state.pictures ?? []).map(() => true) }
}

/** The clips may start only when there are pictures and every one is approved. */
export function allApproved(state: JobState): boolean {
  const pictures = state.pictures ?? []
  return pictures.length > 0 && pictures.every((_, i) => state.pictureApproved?.[i] === true)
}

/** Changes what a scene shows, in every language, so the new picture and the clip both follow it. */
export function editSceneDescription(state: JobState, index: number, text: string): JobState {
  checkIndex(state, index)
  const visual = text.trim()
  if (!visual) throw new PictureReviewError('Describe what the scene should show.')
  if (visual.length > MAX_DESCRIPTION_CHARS) throw new PictureReviewError(`The description is too long. Keep it under ${MAX_DESCRIPTION_CHARS} characters.`)
  const scripts = Object.fromEntries(
    Object.entries(state.scripts ?? {}).map(([language, script]) => [language, script && { ...script, scenes: script.scenes.map((s, i) => (i === index ? { ...s, visual } : s)) }]),
  )
  return { ...state, scripts }
}

export function validateUpload(mimeType: string, bytes: number): void {
  if (mimeType !== 'image/jpeg' && mimeType !== 'image/png') throw new PictureReviewError('Upload a JPG or PNG picture.')
  if (bytes <= 0) throw new PictureReviewError('That file is empty.')
  if (bytes > MAX_UPLOAD_BYTES) throw new PictureReviewError('That picture is too big. Use one under 4 MB.')
}
