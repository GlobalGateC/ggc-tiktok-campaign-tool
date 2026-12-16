import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { CampaignTabs } from '../CampaignTabs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function LaunchPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const { data: c } = await adminClient().from('campaigns').select('name').eq('id', id).maybeSingle()
  if (!c) notFound()
  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-4xl font-bold">{c.name}</h1>
      <CampaignTabs id={id} active="/launch" />
      <div className="mt-10 max-w-xl border-t-2 border-ink pt-8">
        <p className="font-display text-2xl font-bold">Launch is not available yet</p>
        <p className="mt-2 text-steel">This step opens once TikTok approves the tool. Until then, download the approved videos and post them by hand.</p>
      </div>
    </div>
  )
}
