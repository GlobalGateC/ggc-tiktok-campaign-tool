import { getServerEnv } from '../env'

export type StorageOptions = {
  baseUrl?: string
  secretKey?: string
  fetchImpl?: typeof fetch
}

/** Thrown when Supabase Storage refuses a request. Never contains the key. */
export class StorageError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
  ) {
    super(message)
    this.name = 'StorageError'
  }
}

function resolve(o: StorageOptions) {
  const env = o.baseUrl && o.secretKey ? null : getServerEnv()
  return {
    base: (o.baseUrl ?? env!.supabaseUrl).replace(/\/$/, ''),
    key: o.secretKey ?? env!.supabaseSecretKey,
    doFetch: o.fetchImpl ?? fetch,
  }
}

async function fail(response: Response, what: string): Promise<never> {
  const body = (await response.json().catch(() => ({}))) as { message?: string; error?: string }
  throw new StorageError(`${what} failed (HTTP ${response.status}): ${body.message ?? body.error ?? 'no details'}`, response.status)
}

export async function uploadFile(bucket: string, filePath: string, bytes: Uint8Array, mimeType: string, o: StorageOptions = {}): Promise<void> {
  const { base, key, doFetch } = resolve(o)
  const response = await doFetch(`${base}/storage/v1/object/${bucket}/${filePath}`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': mimeType, 'x-upsert': 'true' },
    body: bytes as unknown as BodyInit,
  })
  if (!response.ok) await fail(response, 'Upload')
}

/** A link anyone can open until it expires. Used to hand a picture to Higgsfield, and for downloads. */
export async function signedUrl(bucket: string, filePath: string, expiresInSec: number, o: StorageOptions = {}): Promise<string> {
  const { base, key, doFetch } = resolve(o)
  const response = await doFetch(`${base}/storage/v1/object/sign/${bucket}/${filePath}`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify({ expiresIn: expiresInSec }),
  })
  if (!response.ok) await fail(response, 'Signing a link')
  const body = (await response.json()) as { signedURL: string }
  return `${base}/storage/v1${body.signedURL}`
}

/** Removes files from a bucket, 100 at a time. Missing files are not an error. */
export async function deleteFiles(bucket: string, filePaths: string[], o: StorageOptions = {}): Promise<void> {
  const { base, key, doFetch } = resolve(o)
  for (let i = 0; i < filePaths.length; i += 100) {
    const response = await doFetch(`${base}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: { apikey: key, 'content-type': 'application/json' },
      body: JSON.stringify({ prefixes: filePaths.slice(i, i + 100) }),
    })
    if (!response.ok) await fail(response, 'Deleting files')
  }
}
