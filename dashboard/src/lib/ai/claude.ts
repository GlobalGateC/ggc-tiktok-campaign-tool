import { SCENE_COUNT } from '../pipeline/length'
import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { getServerEnv } from '../env'
import { buildScriptPrompt, buildStrategyPrompt, MAX_NARRATION_WORDS } from './prompts'
import type { Language, StrategyInput, Topic, VideoScript } from './types'

export type ClaudeClient = {
  messages: {
    create: (params: {
      model: string
      max_tokens: number
      system?: string
      messages: { role: 'user'; content: string }[]
    }) => Promise<{ content: Array<{ type: string; text?: string }> }>
  }
}

export type ClaudeDeps = { client?: ClaudeClient; model?: string }

/** Thrown when Claude's answer is not the JSON we asked for. Reports the length only, never the text. */
export class ScriptParseError extends Error {
  constructor(reason: string, rawLength: number) {
    super(`Could not read Claude's answer (${reason}, ${rawLength} characters)`)
    this.name = 'ScriptParseError'
  }
}

const topicSchema = z.object({ title: z.string().min(1), angle: z.string().min(1), whyNow: z.string().min(1) })
const strategySchema = z.object({ topics: z.array(topicSchema).min(8).max(12) })
const scriptSchema = z.object({
  hook: z.string().min(1),
  scenes: z.array(z.object({ narration: z.string().min(1), visual: z.string().min(1) })).length(SCENE_COUNT),
  caption: z.string().min(1),
  hashtags: z.array(z.string()),
})

function resolve(deps: ClaudeDeps): { client: ClaudeClient; model: string } {
  if (deps.client) return { client: deps.client, model: deps.model ?? 'claude-sonnet-5-5' }
  const env = getServerEnv()
  return {
    client: new Anthropic({ apiKey: env.anthropicKey }) as unknown as ClaudeClient,
    model: deps.model ?? env.claudeModel,
  }
}

async function askJson<T>(
  deps: ClaudeDeps,
  prompt: { system: string; user: string },
  schema: z.ZodType<T>,
): Promise<T> {
  const { client, model } = resolve(deps)
  const response = await client.messages.create({
    model,
    max_tokens: 4000,
    system: prompt.system,
    messages: [{ role: 'user', content: prompt.user }],
  })
  const raw = response.content.map((block) => (block.type === 'text' ? (block.text ?? '') : '')).join('')
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new ScriptParseError('not valid JSON', raw.length)
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) throw new ScriptParseError('unexpected shape', raw.length)
  return parsed.data
}

export async function generateStrategy(input: StrategyInput, deps: ClaudeDeps = {}): Promise<Topic[]> {
  const result = await askJson(deps, buildStrategyPrompt(input), strategySchema)
  return result.topics
}

export async function generateScript(
  topic: Topic,
  language: Language,
  input: StrategyInput,
  deps: ClaudeDeps = {},
): Promise<VideoScript> {
  const prompt = buildScriptPrompt(topic, language, input)
  const first = await askJson(deps, prompt, scriptSchema)
  const limit = MAX_NARRATION_WORDS[language]
  const wordCount = (s: string) => s.trim().split(/\s+/).length
  // One or two words over is fine. Further over, a line would run into the next scene, so ask once for a shorter version.
  const tooLong = first.scenes.flatMap((s, i) => (wordCount(s.narration) > limit + 2 ? [`scene ${i + 1} has ${wordCount(s.narration)} words`] : []))
  if (tooLong.length === 0) return { language, ...first }
  const retry = {
    system: prompt.system,
    user: `${prompt.user}\n\nA first version was too long (${tooLong.join(', ')}). Write the whole script again with every narration shorter, at most ${limit} words each.`,
  }
  return { language, ...(await askJson(deps, retry, scriptSchema)) }
}
