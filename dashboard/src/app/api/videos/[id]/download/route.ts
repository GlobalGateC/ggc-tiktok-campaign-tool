import { handleVideoDownload } from '@/lib/videos/download'
import { liveDownloadDeps } from '@/lib/videos/liveDownload'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return handleVideoDownload(liveDownloadDeps(), id, new URL(request.url).searchParams.get('file'))
}
