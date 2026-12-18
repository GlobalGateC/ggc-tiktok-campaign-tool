import { getTeamUser } from '@/lib/supabase/server'
import { endCardPreview } from '@/lib/media/endCardPreview'

export const dynamic = 'force-dynamic'

export async function GET() {
  return endCardPreview((await getTeamUser()) !== null)
}
