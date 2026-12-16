'use client'

import { useState, useTransition } from 'react'
import { endCampaign, reopenCampaign, type SplitState } from './actions'
import { errorText, primaryButton, quietButton } from '@/app/ui'

export function EndCampaign({ campaignId, ended, retentionDays }: { campaignId: string; ended: boolean; retentionDays: number }) {
  const [pending, start] = useTransition()
  const [confirming, setConfirming] = useState(false)
  const [state, setState] = useState<SplitState>()
  const run = (work: () => Promise<SplitState>) => start(async () => (setState(await work()), setConfirming(false)))

  return (
    <div className="mt-6 space-y-3">
      {ended ? (
        <button disabled={pending} className={quietButton} onClick={() => run(() => reopenCampaign(campaignId))}>Reopen campaign</button>
      ) : confirming ? (
        <div className="space-y-3">
          <p className="max-w-prose">End this campaign? Its video files will be deleted {retentionDays} days from now. You can reopen it before then.</p>
          <div className="flex gap-3">
            <button disabled={pending} className={primaryButton} onClick={() => run(() => endCampaign(campaignId))}>End campaign</button>
            <button className={quietButton} onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className={quietButton} onClick={() => setConfirming(true)}>End campaign</button>
      )}
      {state?.error && <p role="alert" className={errorText}>{state.error}</p>}
    </div>
  )
}
