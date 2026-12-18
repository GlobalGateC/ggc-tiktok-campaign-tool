import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { endCardPreview } from '@/lib/media/endCardPreview'

const dir = () => mkdtempSync(path.join(os.tmpdir(), 'endtag-'))

describe('endCardPreview', () => {
  test('signed-out visitors get 401', async () => {
    const res = await endCardPreview(false, dir())
    expect(res.status).toBe(401)
  })
  test('404 when the team has not saved an end tag', async () => {
    const res = await endCardPreview(true, dir())
    expect(res.status).toBe(404)
  })
  test('serves endtag.png as a PNG', async () => {
    const d = dir()
    writeFileSync(path.join(d, 'endtag.png'), Buffer.from([1, 2, 3]))
    const res = await endCardPreview(true, d)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await res.arrayBuffer())).toEqual(Buffer.from([1, 2, 3]))
  })
  test('serves endtag.jpg as a JPEG', async () => {
    const d = dir()
    writeFileSync(path.join(d, 'endtag.jpg'), Buffer.from([9]))
    const res = await endCardPreview(true, d)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
  })
})
