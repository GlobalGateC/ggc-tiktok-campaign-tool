import { readFileSync } from 'node:fs'
import path from 'node:path'
import { brandFiles } from './brand'

/** The end card picture for the Pictures tab, so the team sees what closes every video. Signed-in team only. */
export async function endCardPreview(signedIn: boolean, assetsDir?: string): Promise<Response> {
  if (!signedIn) return new Response('Sign in first', { status: 401 })
  const file = brandFiles(assetsDir).endCardFile
  if (!file) return new Response('No end card saved', { status: 404 })
  const type = path.extname(file).toLowerCase() === '.jpg' ? 'image/jpeg' : 'image/png'
  return new Response(new Uint8Array(readFileSync(file)), { headers: { 'content-type': type, 'cache-control': 'private, max-age=300' } })
}
