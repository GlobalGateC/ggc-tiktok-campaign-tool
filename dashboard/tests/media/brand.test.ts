import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { brandFiles } from '@/lib/media/brand'

function assetsWith(files: string[]): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'assets-'))
  for (const f of files) {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
    writeFileSync(path.join(dir, f), 'x')
  }
  return dir
}

describe('brandFiles music', () => {
  test('no music folder means no music file', () => {
    expect(brandFiles(assetsWith(['banner.png']), 'topic-1').musicFile).toBeUndefined()
  })

  test('an empty music folder, or one with other files only, means no music file', () => {
    expect(brandFiles(assetsWith(['music/.gitkeep', 'music/README.txt']), 'topic-1').musicFile).toBeUndefined()
  })

  test('one track is used for every topic', () => {
    const dir = assetsWith(['music/only.mp3'])
    for (const seed of ['a', 'b', 'c']) expect(brandFiles(dir, seed).musicFile).toBe(path.join(dir, 'music', 'only.mp3'))
  })

  test('the same topic always gets the same track, and several tracks are all used', () => {
    const dir = assetsWith(['music/one.mp3', 'music/two.wav', 'music/three.m4a'])
    const seeds = Array.from({ length: 40 }, (_, i) => `topic-${i}`)
    const picks = seeds.map((s) => brandFiles(dir, s).musicFile)
    expect(seeds.map((s) => brandFiles(dir, s).musicFile)).toEqual(picks)
    expect(new Set(picks).size).toBe(3)
  })
})
