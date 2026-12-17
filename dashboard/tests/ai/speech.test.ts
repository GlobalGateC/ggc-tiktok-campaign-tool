import { describe, expect, test } from 'vitest'
import { DEFAULT_VOICE, generateSpeech, SpeechError } from '@/lib/ai/speech'
import { pcmToWav, wavDurationSec } from '@/lib/media/wav'

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status })
const audioReply = (mimeType: string, bytes: Uint8Array) =>
  reply({ candidates: [{ content: { parts: [{ inlineData: { mimeType, data: b64(bytes) } }] } }] })

describe('generateSpeech', () => {
  test('returns the WAV file Google sends back as it is', async () => {
    const wav = pcmToWav(new Uint8Array(48000), 24000)
    const out = await generateSpeech('Hello there.', { apiKey: 'k', fetchImpl: audioReply('audio/wav', wav) as typeof fetch })
    expect(new TextDecoder().decode(out.slice(0, 4))).toBe('RIFF')
    expect(wavDurationSec(out)).toBeCloseTo(1, 3)
  })

  test('wraps raw PCM audio in a WAV header, using the sample rate Google names', async () => {
    const out = await generateSpeech('Hola.', { apiKey: 'k', fetchImpl: audioReply('audio/L16;codec=pcm;rate=24000', new Uint8Array(96000)) as typeof fetch })
    expect(wavDurationSec(out)).toBeCloseTo(2, 3)
  })

  test('sends only the script text (never a style instruction, which the voice would read aloud), the chosen voice and AUDIO output', async () => {
    let sent: { url: string; headers: Record<string, string>; body: Record<string, unknown> } | undefined
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent = { url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) }
      return audioReply('audio/wav', pcmToWav(new Uint8Array(480), 24000))()
    }) as unknown as typeof fetch
    await generateSpeech('Tell us what you import.', { apiKey: 'secret-key', voice: 'Charon', fetchImpl })
    expect(sent!.url).toContain('gemini-3.8-flash-tts:generateContent')
    expect(sent!.headers['x-goog-api-key']).toBe('secret-key')
    expect(sent!.body.contents).toEqual([{ parts: [{ text: 'Tell us what you import.' }] }])
    expect(sent!.body).not.toHaveProperty('systemInstruction')
    const config = sent!.body.generationConfig as { responseModalities: string[]; speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } } }
    expect(config.responseModalities).toEqual(['AUDIO'])
    expect(config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Charon')
  })

  test('uses the default voice when none is given', async () => {
    let voice = ''
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      voice = JSON.parse(String(init.body)).generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName
      return audioReply('audio/wav', pcmToWav(new Uint8Array(480), 24000))()
    }) as unknown as typeof fetch
    await generateSpeech('Hi.', { apiKey: 'k', fetchImpl })
    expect(voice).toBe(DEFAULT_VOICE)
  })

  test('an HTTP error names the status and never contains the key', async () => {
    const fetchImpl = reply({ error: { status: 'RESOURCE_EXHAUSTED', message: 'quota used up' } }, 429) as typeof fetch
    const error = await generateSpeech('Hi.', { apiKey: 'secret-key', fetchImpl }).catch((e) => e)
    expect(error).toBeInstanceOf(SpeechError)
    expect(error.message).toMatch(/429/)
    expect(error.message).toMatch(/RESOURCE_EXHAUSTED/)
    expect(error.message).not.toContain('secret-key')
  })

  test('a reply with no audio is an error', async () => {
    const error = await generateSpeech('Hi.', { apiKey: 'k', fetchImpl: reply({ candidates: [{ finishReason: 'OTHER' }] }) as typeof fetch }).catch((e) => e)
    expect(error).toBeInstanceOf(SpeechError)
    expect(error.message).toMatch(/no audio/i)
  })

  test('empty text is refused before any request is made', async () => {
    let called = false
    const fetchImpl = (async () => ((called = true), new Response('{}'))) as unknown as typeof fetch
    await expect(generateSpeech('   ', { apiKey: 'k', fetchImpl })).rejects.toThrow(/empty/i)
    expect(called).toBe(false)
  })
})
