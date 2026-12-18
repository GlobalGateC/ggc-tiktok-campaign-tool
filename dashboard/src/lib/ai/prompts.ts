import { SCENE_COUNT, SCENE_SECONDS, VIDEO_SECONDS } from '../pipeline/length'
import { DEFAULT_PEOPLE_MIX, peopleSceneCount, type PeopleMix } from '../campaign/peopleMix'
import type { Language, Objective, StrategyInput, Topic } from './types'

const LANGUAGE_NAME: Record<Language, string> = { en: 'English', es: 'Spanish' }

/** Most words one scene may say. Spanish takes longer to say the same thing, so it gets fewer words; this keeps each line inside its 5 seconds. */
export const MAX_NARRATION_WORDS: Record<Language, number> = { en: 12, es: 10 }

const COMPANY =
  'Global Gate Consulting helps companies with international trade: tariffs, exporting to the United States, and finding international buyers and suppliers.'

const RULES = [
  'Do not promise or guarantee results, savings, approvals or legal outcomes.',
  'Do not give legal advice. Say what is changing and suggest talking to an expert.',
  'Write for TikTok: short, clear, no jargon, spoken language.',
].join('\n')

/** What the last scene must say, so the video does what the campaign goal asks. */
const CALL_TO_ACTION: Record<Objective, string> = {
  traffic:
    'The goal is website visits. The last scene narration must end by telling the viewer to visit globalgateconsulting.com. Write the address exactly like that, as plain text.',
  leads:
    'The goal is leads. The last scene narration must end by telling the viewer to write to consulting@globalgateconsulting.com. Write the address exactly like that, as plain text.',
  consultations:
    'The goal is consultations. The last scene narration must end by inviting the viewer to book a consultation at globalgateconsulting.com. Write the address exactly like that, as plain text.',
  awareness:
    'The goal is awareness. The last scene narration must end by naming the company, Global Gate Consulting. Do not give any web address or email.',
}

const NO_PEOPLE_PLACES =
  'a modern place, a city view, a container port or cargo, a document or laptop on a desk, a detail of an object'

/** Which scenes show people, from the campaign's "People in the videos" setting. */
function peopleInstruction(mix: PeopleMix = DEFAULT_PEOPLE_MIX): string {
  const withPeople = peopleSceneCount(mix)
  if (withPeople === 0) {
    return `No scene shows people: no faces, hands or workers in any picture. Show ${NO_PEOPLE_PLACES}.`
  }
  const without = SCENE_COUNT - withPeople
  const spread = withPeople === without ? 'Alternate them' : 'Spread them out so the same kind never comes twice in a row'
  return `Balance the pictures: exactly ${withPeople} scenes show people (a professional, a team, a client) and exactly ${without} scenes show no people at all (${NO_PEOPLE_PLACES}). ${spread}, and start with whichever fits the hook best.`
}

/** Settings to choose from, so a video does not show the same kind of place six times. */
const PLACE_MENU = [
  'a container port with ship-to-shore cranes',
  'an air cargo apron with a freighter being loaded',
  'a rail yard with stacked container trains',
  'a bright automated warehouse with high racking and conveyors',
  'a customs gate with trucks queuing',
  'a truck yard or distribution hub with trucks at loading docks',
  'a modern office or co-working space',
  'a modern city street',
].join('; ')

const PLACES_AND_LIGHT = [
  `Use a different kind of place in every scene, so no two scenes look alike. Choose from: ${PLACE_MENU}. Pick the places that fit the topic.`,
  'Use one lighting for the whole video, the same in every scene: either golden hour or bright daylight, whichever fits the topic. Never night, dusk or dark scenes.',
].join('\n')

function brief(input: StrategyInput): string {
  return [
    `Campaign type: ${input.campaignType}`,
    `Countries: ${input.countries.join(', ')}`,
    `Goal: ${input.objective}`,
    `Audience: ${input.audience}`,
    `Brand guide: ${input.brandGuide}`,
  ].join('\n')
}

export function buildStrategyPrompt(input: StrategyInput): { system: string; user: string } {
  return {
    system: `${COMPANY}\n${RULES}\nAnswer with JSON only, no other text.`,
    user: [
      brief(input),
      '',
      'Suggest between 8 and 12 TikTok video topics for this campaign.',
      'Reply as JSON: {"topics":[{"title":"...","angle":"...","whyNow":"..."}]}',
      'title: short topic name. angle: the point of view of the video. whyNow: why it matters this week.',
    ].join('\n'),
  }
}

export function buildScriptPrompt(
  topic: Topic,
  language: Language,
  input: StrategyInput,
): { system: string; user: string } {
  const name = LANGUAGE_NAME[language]
  return {
    system: `${COMPANY}\n${RULES}\nWrite everything in ${name}. Answer with JSON only, no other text.`,
    user: [
      brief(input),
      '',
      `Topic: ${topic.title}`,
      `Angle: ${topic.angle}`,
      `Why now: ${topic.whyNow}`,
      '',
      `Write a TikTok video script in ${name} with exactly ${SCENE_COUNT} scenes of about ${SCENE_SECONDS} seconds each, ${VIDEO_SECONDS} seconds in all.`,
      `Tell one story: scene 1 is the hook that stops the scroll, the middle scenes explain the point one step at a time, and scene ${SCENE_COUNT} is the call to action. Each scene continues from the one before.`,
      'Reply as JSON: {"hook":"...","scenes":[{"narration":"...","visual":"..."}],"caption":"...","hashtags":["#..."]}',
      CALL_TO_ACTION[input.objective],
      'The call to action counts inside the scene length, so keep that last narration short and spoken.',
      `narration: what is said in the scene, at most ${MAX_NARRATION_WORDS[language]} words, because it must be spoken in about ${SCENE_SECONDS} seconds. visual: what the viewer sees, described in English for an image generator.`,
      peopleInstruction(input.peopleMix),
      PLACES_AND_LIGHT,
      'The look is modern and fresh: bright contemporary offices and co-working spaces, clean architecture, modern city streets, daylight. Avoid dark, gritty, old or heavy-industrial settings such as factories and rusty warehouses. Cargo and ports are fine when they look clean, current and well lit.',
      'Every visual is a realistic, cinematic photograph of a real place or real people, shot on a professional cinema camera with natural light. Never an illustration, drawing, cartoon, flat or vector graphic, and never a white background or blank space: the scene fills the whole frame. Brand colors may appear only as small details inside the scene. No text, logos or numbers in the picture.',
    ].join('\n'),
  }
}
