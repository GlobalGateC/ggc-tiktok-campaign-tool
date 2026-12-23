import { describe, expect, test } from 'vitest'
import {
  allApproved, approveAll, assertScene, editSceneDescription, PictureReviewError, replacePicture, restorePicture, setApproved, validateUpload,
  MAX_UPLOAD_BYTES, MAX_DESCRIPTION_CHARS,
} from '@/lib/pictures/review'
import type { JobState } from '@/lib/jobs/runner'
import type { VideoScript } from '@/lib/ai/types'

const pic = (n: string) => ({ path: `p/${n}.jpg`, mime: 'image/jpeg' })
const state = (): JobState => ({ pictures: [pic('a1'), pic('a2'), pic('a3')] })

describe('replacePicture', () => {
  test('puts the new picture in, keeps the old one in history and clears that approval', () => {
    const s = setApproved(state(), 1, true)
    const out = replacePicture(s, 1, pic('b2'))
    expect(out.pictures![1]).toEqual(pic('b2'))
    expect(out.pictureHistory![1]).toEqual([pic('a2')])
    expect(out.pictureApproved![1]).toBe(false)
  })
  test('does not touch the other pictures and does not change the input', () => {
    const s = state()
    const out = replacePicture(s, 0, pic('b1'))
    expect(out.pictures![2]).toEqual(pic('a3'))
    expect(s.pictures![0]).toEqual(pic('a1'))
  })
  test('refuses a scene that does not exist', () => {
    expect(() => replacePicture(state(), 9, pic('x'))).toThrow(PictureReviewError)
  })
})

describe('restorePicture', () => {
  test('goes back one version at a time', () => {
    let s = replacePicture(state(), 0, pic('b1'))
    s = replacePicture(s, 0, pic('c1'))
    s = restorePicture(s, 0)
    expect(s.pictures![0]).toEqual(pic('b1'))
    s = restorePicture(s, 0)
    expect(s.pictures![0]).toEqual(pic('a1'))
  })
  test('refuses when there is nothing earlier, and un-approves the picture it restores', () => {
    expect(() => restorePicture(state(), 0)).toThrow(/earlier/i)
    const s = setApproved(replacePicture(state(), 0, pic('b1')), 0, true)
    expect(restorePicture(s, 0).pictureApproved![0]).toBe(false)
  })
})

describe('approval', () => {
  test('all approved only when every picture is', () => {
    let s = state()
    expect(allApproved(s)).toBe(false)
    s = setApproved(s, 0, true); s = setApproved(s, 1, true)
    expect(allApproved(s)).toBe(false)
    expect(allApproved(setApproved(s, 2, true))).toBe(true)
  })
  test('approveAll approves every scene and an empty state is never approved', () => {
    expect(allApproved(approveAll(state()))).toBe(true)
    expect(allApproved({})).toBe(false)
    expect(allApproved({ pictures: [] })).toBe(false)
  })
})

describe('editSceneDescription', () => {
  const script = (language: 'en' | 'es'): VideoScript => ({
    language, hook: 'h', caption: 'c', hashtags: [],
    scenes: [1, 2, 3].map((n) => ({ narration: `n${n}`, visual: `v${n}` })),
  })
  const withScripts = (): JobState => ({ ...state(), scripts: { en: script('en'), es: script('es') } })

  test('changes the scene in every language and leaves the spoken lines alone', () => {
    const out = editSceneDescription(withScripts(), 1, '  A warehouse at dawn ')
    expect(out.scripts!.en!.scenes[1].visual).toBe('A warehouse at dawn')
    expect(out.scripts!.es!.scenes[1].visual).toBe('A warehouse at dawn')
    expect(out.scripts!.en!.scenes[1].narration).toBe('n2')
    expect(out.scripts!.en!.scenes[0].visual).toBe('v1')
  })
  test('refuses an empty or very long description', () => {
    expect(() => editSceneDescription(withScripts(), 0, '  ')).toThrow(PictureReviewError)
    expect(() => editSceneDescription(withScripts(), 0, 'x'.repeat(MAX_DESCRIPTION_CHARS + 1))).toThrow(/too long/i)
  })
})

describe('validateUpload', () => {
  test('accepts JPG and PNG up to the size limit', () => {
    expect(() => validateUpload('image/jpeg', 1000)).not.toThrow()
    expect(() => validateUpload('image/png', MAX_UPLOAD_BYTES)).not.toThrow()
  })
  test('refuses other types, empty files and files that are too big, in plain words', () => {
    expect(() => validateUpload('image/gif', 1000)).toThrow(/JPG or PNG/)
    expect(() => validateUpload('application/pdf', 1000)).toThrow(/JPG or PNG/)
    expect(() => validateUpload('image/png', 0)).toThrow(/empty/i)
    expect(() => validateUpload('image/png', MAX_UPLOAD_BYTES + 1)).toThrow(/too big/i)
  })
})

describe('assertScene', () => {
  test('accepts a whole number inside the pictures', () => {
    expect(assertScene(state(), 0)).toBe(0)
    expect(assertScene(state(), 2)).toBe(2)
  })
  test('refuses text, path tricks, fractions, negatives and numbers past the end', () => {
    for (const bad of ['1', '0/../x', '../..', 1.5, -1, 3, NaN, Infinity, null, undefined]) expect(() => assertScene(state(), bad)).toThrow(PictureReviewError)
  })
})

describe('a changed picture and its clip', () => {
  const made = (): JobState => ({
    ...state(),
    clips: [1, 2, 3].map((n) => ({ key: `k${n}`, status: 'done' as const, path: `c/${n}.mp4` })),
  })
  test('replacing a picture throws away only that scene\'s clip', () => {
    const out = replacePicture(made(), 1, pic('b2'))
    expect(out.clips![1].status).toBe('pending')
    expect(out.clips![1].key).not.toBe('k2')
    expect(out.clips![0]).toEqual(made().clips![0])
  })
  test('going back to an earlier picture does the same', () => {
    const s = { ...replacePicture(state(), 0, pic('b1')), clips: made().clips }
    expect(restorePicture(s, 0).clips![0].status).toBe('pending')
  })
})
