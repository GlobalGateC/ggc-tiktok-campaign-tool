import { requireUser } from '@/lib/supabase/server'
import { CampaignForm } from './CampaignForm'

export default async function NewCampaignPage() {
  await requireUser()
  return (
    <div>
      <h1 className="font-display text-4xl font-bold">New campaign</h1>
      <p className="mb-10 mt-2 max-w-prose text-steel">Tell us who the campaign is for. Next, the tool suggests how to split the budget and which topics to make videos about.</p>
      <CampaignForm />
    </div>
  )
}
