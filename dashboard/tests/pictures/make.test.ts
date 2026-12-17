import { describe, expect, test } from 'vitest'
import { makeNewPicture } from '@/lib/pictures/make'
import { stubProviders } from '@/lib/ai/stub'
import type { JobState } from '@/lib/jobs/runner'
import type { VideoScript } from '@/lib/ai/types'

const script: VideoScript = { language: 'en', hook: 'h', caption: 'c', hashtags: [], scenes: [1, 2, 3].map((n) => ({ narration: `n${n}`, visual: `Visual ${n}` })) }
const state: JobState = { scripts: { en: script }, pictures: [1, 2, 3].map((n) => ({ path: `jobs/j/picture-${n}.jpg`, mime: 'image/jpeg' })) }

function rig() {
  const put: string[] = []
  const prompts: { prompt: string; ref: boolean }[] = []
  const base = stubProviders({ imageUsd: 0.11 })
  const providers = { ...base, image: async (prompt: string, ref?: { bytes: Uint8Array; mimeType: string }) => (prompts.push({ prompt, ref: Boolean(ref) }), base.image(prompt, ref)) }
  const store = { put: async (p: string) => void put.push(p), get: async () => new Uint8Array([1, 2, 3]), signedUrl: async () => 'https://x' }
  return { providers, store, put, prompts }
}

describe('makeNewPicture', () => {
  test('scene 1 is made without a reference, a later scene uses picture 1 as the reference', async () => {
    const r = rig()
    await makeNewPicture(r, { jobId: 'j', state, index: 0 })
    await makeNewPicture(r, { jobId: 'j', state, index: 2 })
    expect(r.prompts.map((p) => p.ref)).toEqual([false, true])
  })
  test('uses the scene description from the script, the shared picture style, and a new file name each time', async () => {
    const r = rig()
    const a = await makeNewPicture(r, { jobId: 'j', state, index: 1 })
    const b = await makeNewPicture(r, { jobId: 'j', state, index: 1 })
    expect(r.prompts[0].prompt).toContain('Visual 2')
    expect(r.prompts[0].prompt).toMatch(/photograph/i)
    expect(a.picture.path).not.toBe(b.picture.path)
    expect(a.picture.path).toMatch(/^jobs\/j\/picture-2-.+\.jpg$/)
    expect(r.put).toEqual([a.picture.path, b.picture.path])
  })
  test('reports what it cost', async () => {
    expect((await makeNewPicture(rig(), { jobId: 'j', state, index: 0 })).usd).toBe(0.11)
  })
})
