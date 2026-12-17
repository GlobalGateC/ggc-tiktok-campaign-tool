import { describe, expect, test } from 'vitest'
import { generateScript, generateStrategy, ScriptParseError, type ClaudeClient } from '@/lib/ai/claude'
import { buildScriptPrompt } from '@/lib/ai/prompts'
import type { StrategyInput, Topic } from '@/lib/ai/types'

const input: StrategyInput = {
  campaignType: 'tariff news',
  countries: ['United States', 'Mexico'],
  objective: 'leads',
  audience: 'small importers',
  languages: ['en', 'es'],
  brandGuide: 'Friendly, expert tone. Never promise savings.',
}

const topic: Topic = { title: 'New US tariff rules', angle: 'What importers must do this week', whyNow: 'Rules change on Friday' }

function fakeClient(text: string, seen: { model?: string; user?: string } = {}): ClaudeClient {
  return {
    messages: {
      create: async (p) => {
        seen.model = p.model
        seen.user = p.messages[0].content
        return { content: [{ type: 'text', text }] }
      },
    },
  }
}

const topics = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ title: `T${i}`, angle: `A${i}`, whyNow: `W${i}` }))

const script = (scenes: number) => ({
  hook: 'Tariffs just changed',
  scenes: Array.from({ length: scenes }, (_, i) => ({ narration: `Narration ${i}`, visual: `Visual ${i}` })),
  caption: 'What importers need to know',
  hashtags: ['#tariffs', '#import'],
})

describe('generateStrategy', () => {
  test('returns the topics from valid JSON', async () => {
    const result = await generateStrategy(input, { client: fakeClient(JSON.stringify({ topics: topics(8) })) })
    expect(result).toHaveLength(8)
    expect(result[0]).toEqual({ title: 'T0', angle: 'A0', whyNow: 'W0' })
  })

  test('accepts JSON wrapped in a markdown fence', async () => {
    const text = '```json\n' + JSON.stringify({ topics: topics(8) }) + '\n```'
    await expect(generateStrategy(input, { client: fakeClient(text) })).resolves.toHaveLength(8)
  })

  test('invalid JSON throws ScriptParseError that reports the length but not the text', async () => {
    const raw = 'this is not json at all'
    const err = await generateStrategy(input, { client: fakeClient(raw) }).catch((e) => e)
    expect(err).toBeInstanceOf(ScriptParseError)
    expect(err.message).toContain(String(raw.length))
    expect(err.message).not.toContain(raw)
  })

  test('a topic without a title throws ScriptParseError', async () => {
    const bad = topics(8).map((t, i) => (i === 3 ? { angle: 'x', whyNow: 'y' } : t))
    await expect(generateStrategy(input, { client: fakeClient(JSON.stringify({ topics: bad })) })).rejects.toBeInstanceOf(ScriptParseError)
  })

  test('fewer than 8 or more than 12 topics throws ScriptParseError', async () => {
    await expect(generateStrategy(input, { client: fakeClient(JSON.stringify({ topics: topics(7) })) })).rejects.toBeInstanceOf(ScriptParseError)
    await expect(generateStrategy(input, { client: fakeClient(JSON.stringify({ topics: topics(13) })) })).rejects.toBeInstanceOf(ScriptParseError)
  })

  test('uses the configured model', async () => {
    const seen: { model?: string } = {}
    await generateStrategy(input, { client: fakeClient(JSON.stringify({ topics: topics(8) }), seen), model: 'claude-test-model' })
    expect(seen.model).toBe('claude-test-model')
  })
})

describe('generateScript', () => {
  test('returns a script with exactly 3 scenes and the requested language', async () => {
    const result = await generateScript(topic, 'es', input, { client: fakeClient(JSON.stringify(script(3))) })
    expect(result.language).toBe('es')
    expect(result.scenes).toHaveLength(3)
    expect(result.hashtags).toEqual(['#tariffs', '#import'])
  })

  test('2 scenes or 4 scenes throws ScriptParseError', async () => {
    await expect(generateScript(topic, 'en', input, { client: fakeClient(JSON.stringify(script(2))) })).rejects.toBeInstanceOf(ScriptParseError)
    await expect(generateScript(topic, 'en', input, { client: fakeClient(JSON.stringify(script(4))) })).rejects.toBeInstanceOf(ScriptParseError)
  })

  test('keeps Spanish characters intact', async () => {
    const s = script(3)
    s.caption = '¿Qué cambió con los aranceles, señor Núñez?'
    const result = await generateScript(topic, 'es', input, { client: fakeClient(JSON.stringify(s)) })
    expect(result.caption).toBe('¿Qué cambió con los aranceles, señor Núñez?')
  })
})

describe('buildScriptPrompt', () => {

  test('the visual instruction asks for realistic cinematic scenes and rules out illustrations and blank backgrounds', () => {
    const { user } = buildScriptPrompt(topic, 'en', input)
    expect(user).toMatch(/realistic/i)
    expect(user).toMatch(/cinematic/i)
    expect(user).toMatch(/never.*illustration/i)
    expect(user).toMatch(/white background|blank background/i)
  })
  test('Spanish prompt asks for Spanish, carries the brand guide and forbids promises about results', () => {
    const { system, user } = buildScriptPrompt(topic, 'es', input)
    const all = `${system}\n${user}`
    expect(all).toContain('Spanish')
    expect(all).toContain('Never promise savings.')
    expect(all).toMatch(/do not (promise|guarantee)/i)
    expect(all).toContain('New US tariff rules')
  })

  test('English prompt asks for English and exactly 3 scenes', () => {
    const { system, user } = buildScriptPrompt(topic, 'en', input)
    const all = `${system}\n${user}`
    expect(all).toContain('English')
    expect(all).toMatch(/exactly 3 scenes/i)
  })
})
