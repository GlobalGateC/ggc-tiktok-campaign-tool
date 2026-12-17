/**
 * The shared look of every video, supplied by the user (2026-12-17) as a generic quality prompt.
 * The "core idea" part of that prompt (Trade Intelligence as the central subject) is left out on purpose:
 * the subject of each video comes from its topic, and the approved brand guide promotes every service.
 */

/** For the still picture of each scene: what the image looks like. */
export const VISUAL_STYLE =
  'Ultra-realistic cinematic commercial with a modern, fresh, contemporary look: bright airy offices and co-working spaces, glass and light wood, clean minimal interiors, modern city streets and skylines, current architecture, daylight and soft natural light, realistic materials, subtle reflections, shallow depth of field, clean cinematic contrast, refined blue and warm neutral color palette. Never a dark, gritty or heavy-industry look.'

/** For the clip: how the camera moves and how real it feels. */
export const CAMERA_AND_REALISM =
  'Realistic cinematic lens behavior, controlled dolly and tracking movements, natural motion blur, accurate perspective, multiple focus planes, foreground and background separation, realistic material response, physically believable transitions. Consistent color grading, lighting direction and visual continuity.'

/** Used in both the picture and the clip prompt. */
export const NEGATIVE_CONSTRAINTS =
  'No robots, no floating holographic screens, no exaggerated sci-fi effects, no random symbols, no distorted interfaces, no unreadable text, no flickering UI, no artificial-looking environments, no abrupt camera movements, no visual morphing.'

export const STABILITY = 'Stable visual continuity throughout. No deformation. No flickering. No ghosting. Realistic physics.'

/** Protects people shots, the usual weak spot of AI video. Used in both the picture and the clip prompt. */
export const HUMAN_REALISM = 'Natural faces and hands, natural skin texture, no distorted faces, no extra fingers.'

/** One camera move per scene so the three clips do not feel like the same shot three times. Cycles if there are more scenes. */
const CAMERA_MOVES = [
  'a slow dolly-in that establishes the place',
  'a smooth lateral tracking shot that follows the action',
  'a slow push-in with a gentle focus shift to the subject',
]
export const cameraMove = (sceneIndex: number) => CAMERA_MOVES[sceneIndex % CAMERA_MOVES.length]

/** What the clips should sound like: only the place and a quiet music bed. The voice-over is added separately. */
export const AUDIO_DIRECTION = 'Upbeat, energetic, modern instrumental background music with a steady driving beat, plus light ambient sound of the place. No speech, no voices, no dialogue.'

/** The scene text ends in exactly one full stop, whether or not the writer added one. */
const sentence = (text: string) => `${text.trim().replace(/[.!?\s]+$/, '')}.`

/** The prompt for the still picture of one scene. `intro` is the reference-picture sentence, when there is one. */
export const buildPicturePrompt = (visual: string, intro = '') =>
  `${intro}${sentence(visual)} Photograph, vertical 9:16, full frame with no empty space. ${VISUAL_STYLE} ${HUMAN_REALISM} ${NEGATIVE_CONSTRAINTS}`

/** The prompt for the clip of one scene. The movement comes first, because the picture already fixes the look. */
export const buildClipPrompt = (visual: string, sceneIndex: number) =>
  `${sentence(visual)} Camera: ${cameraMove(sceneIndex)}, one continuous shot, gentle natural movement. ${AUDIO_DIRECTION} ${VISUAL_STYLE} ${CAMERA_AND_REALISM} ${HUMAN_REALISM} ${NEGATIVE_CONSTRAINTS} ${STABILITY}`
