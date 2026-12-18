import { SCENE_COUNT } from '../pipeline/length'

/** How many scenes of a video show people. The client picks one per campaign. */
export const PEOPLE_MIXES = ['none', 'some', 'balanced', 'mostly'] as const
export type PeopleMix = (typeof PEOPLE_MIXES)[number]

export const DEFAULT_PEOPLE_MIX: PeopleMix = 'balanced'

/** Labels for the New campaign form and the Strategy page. */
export const PEOPLE_MIX_LABELS: Record<PeopleMix, string> = {
  none: 'No people: places, cargo and objects only',
  some: 'A few people: about a third of the scenes',
  balanced: 'A balance: about half of the scenes',
  mostly: 'Mostly people: about two thirds of the scenes',
}

/** The share of scenes with people for each choice (none 0, some 1/3, balanced 1/2, mostly 2/3). */
const SHARE: Record<PeopleMix, number> = { none: 0, some: 1 / 3, balanced: 1 / 2, mostly: 2 / 3 }

/** Whole scenes, because a scene either shows people or it does not (6 scenes: 0, 2, 3 or 4). */
export function peopleSceneCount(mix: PeopleMix, sceneCount: number = SCENE_COUNT): number {
  return Math.min(sceneCount, Math.max(0, Math.round(sceneCount * SHARE[mix])))
}

/** Anything that is not one of the four choices (for example a campaign saved before this setting) is balanced. */
export function parsePeopleMix(value: unknown): PeopleMix {
  return PEOPLE_MIXES.find((m) => m === value) ?? DEFAULT_PEOPLE_MIX
}
