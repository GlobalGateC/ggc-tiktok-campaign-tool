import { describe, expect, test } from 'vitest'
import { generateScript, generateStrategy, ScriptParseError, type ClaudeClient } from '@/lib/ai/claude'
import { buildScriptPrompt } from '@/lib/ai/prompts'
import { SCENE_COUNT } from '@/lib/pipeline/length'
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
  test('returns a script with exactly the right number of scenes and the requested language', async () => {
    const result = await generateScript(topic, 'es', input, { client: fakeClient(JSON.stringify(script(SCENE_COUNT))) })
    expect(result.language).toBe('es')
    expect(result.scenes).toHaveLength(SCENE_COUNT)
    expect(result.hashtags).toEqual(['#tariffs', '#import'])
  })

  test('too few or too many scenes throws ScriptParseError', async () => {
    await expect(generateScript(topic, 'en', input, { client: fakeClient(JSON.stringify(script(SCENE_COUNT - 1))) })).rejects.toBeInstanceOf(ScriptParseError)
    await expect(generateScript(topic, 'en', input, { client: fakeClient(JSON.stringify(script(SCENE_COUNT + 1))) })).rejects.toBeInstanceOf(ScriptParseError)
  })

  test('keeps Spanish characters intact', async () => {
    const s = script(SCENE_COUNT)
    s.caption = '¿Qué cambió con los aranceles, señor Núñez?'
    const result = await generateScript(topic, 'es', input, { client: fakeClient(JSON.stringify(s)) })
    expect(result.caption).toBe('¿Qué cambió con los aranceles, señor Núñez?')
  })
})

describe('buildScriptPrompt', () => {
  test('asks for half the scenes with people, half without, and a modern look rather than an industrial one', () => {
    const { user } = buildScriptPrompt(topic, 'en', input)
    expect(user).toMatch(/exactly 3 scenes show people/i)
    expect(user).toMatch(/exactly 3 scenes show no people/i)
    expect(user).toMatch(/modern and fresh/i)
    expect(user).toMatch(/avoid dark, gritty/i)
  })

  test('asks for a different kind of place in each scene, taken from a menu of logistics settings', () => {
    const { user } = buildScriptPrompt(topic, 'en', input)
    expect(user).toMatch(/different kind of place in every scene/i)
    for (const place of ['container port', 'air cargo', 'rail yard', 'warehouse', 'customs gate', 'truck']) {
      expect(user).toMatch(new RegExp(place, 'i'))
    }
  })

  test('asks for one lighting for the whole video and never night', () => {
    const { user } = buildScriptPrompt(topic, 'en', input)
    expect(user).toMatch(/one lighting for the whole video/i)
    expect(user).toMatch(/golden hour/i)
    expect(user).toMatch(/bright daylight/i)
    expect(user).toMatch(/never night/i)
  })

  test('the place menu and the lighting rule do not depend on the people choice', () => {
    for (const peopleMix of ['none', 'some', 'balanced', 'mostly'] as const) {
      const { user } = buildScriptPrompt(topic, 'en', { ...input, peopleMix })
      expect(user).toMatch(/different kind of place in every scene/i)
      expect(user).toMatch(/one lighting for the whole video/i)
    }
  })

  test('with no people, no scene shows people, faces, hands or workers', () => {
    const { user } = buildScriptPrompt(topic, 'en', { ...input, peopleMix: 'none' })
    expect(user).toMatch(/no scene shows people/i)
    expect(user).toMatch(/faces, hands or workers/i)
    expect(user).not.toMatch(/scenes show people \(/i)
  })

  test('some people asks for 2 of 6 scenes with people and 4 without', () => {
    const { user } = buildScriptPrompt(topic, 'en', { ...input, peopleMix: 'some' })
    expect(user).toMatch(/exactly 2 scenes show people/i)
    expect(user).toMatch(/exactly 4 scenes show no people/i)
  })

  test('mostly people asks for 4 of 6 scenes with people and 2 without', () => {
    const { user } = buildScriptPrompt(topic, 'en', { ...input, peopleMix: 'mostly' })
    expect(user).toMatch(/exactly 4 scenes show people/i)
    expect(user).toMatch(/exactly 2 scenes show no people/i)
  })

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

  test('English prompt asks for English and the exact number of scenes', () => {
    const { system, user } = buildScriptPrompt(topic, 'en', input)
    const all = `${system}\n${user}`
    expect(all).toContain('English')
    expect(all).toMatch(new RegExp(`exactly ${SCENE_COUNT} scenes`, 'i'))
    expect(all).toMatch(/call to action/i)
  })
})

describe('call to action by campaign goal', () => {
  const user = (objective: StrategyInput['objective'], language: 'en' | 'es' = 'en') =>
    buildScriptPrompt(topic, language, { ...input, objective }).user

  test('traffic: the last scene says the website address', () => {
    const u = user('traffic')
    expect(u).toMatch(/last scene/i)
    expect(u).toContain('globalgateconsulting.com')
  })

  test('leads: the last scene points to the contact email', () => {
    expect(user('leads')).toContain('consulting@globalgateconsulting.com')
  })

  test('consultations: the last scene invites a consultation and gives the website', () => {
    const u = user('consultations')
    expect(u).toMatch(/consultation/i)
    expect(u).toContain('globalgateconsulting.com')
  })

  test('awareness: the last scene closes with the brand name only, no address', () => {
    const u = user('awareness')
    expect(u).toContain('Global Gate Consulting')
    expect(u).not.toContain('globalgateconsulting.com')
  })

  test('the address is written as plain text so the voice and subtitles carry it', () => {
    expect(user('traffic', 'es')).toMatch(/narration/i)
  })
})
