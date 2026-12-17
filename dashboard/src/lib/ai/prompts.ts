import type { Language, StrategyInput, Topic } from './types'

const LANGUAGE_NAME: Record<Language, string> = { en: 'English', es: 'Spanish' }

const COMPANY =
  'Global Gate Consulting helps companies with international trade: tariffs, exporting to the United States, and finding international buyers and suppliers.'

const RULES = [
  'Do not promise or guarantee results, savings, approvals or legal outcomes.',
  'Do not give legal advice. Say what is changing and suggest talking to an expert.',
  'Write for TikTok: short, clear, no jargon, spoken language.',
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
      `Write a TikTok video script in ${name} with exactly 3 scenes of about 5 seconds each.`,
      'Reply as JSON: {"hook":"...","scenes":[{"narration":"...","visual":"..."}],"caption":"...","hashtags":["#..."]}',
      'narration: what is said in the scene (about 12 words). visual: what the viewer sees, described in English for an image generator.',
      'Every visual is a realistic, cinematic photograph of a real place or real people, shot on a professional cinema camera with natural light. Never an illustration, drawing, cartoon, flat or vector graphic, and never a white background or blank space: the scene fills the whole frame. Brand colors may appear only as small details inside the scene. No text, logos or numbers in the picture.',
    ].join('\n'),
  }
}
