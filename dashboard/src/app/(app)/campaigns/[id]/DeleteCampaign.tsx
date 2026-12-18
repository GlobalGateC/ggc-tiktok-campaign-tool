'use client'

import { useState, useTransition } from 'react'
import { deleteCampaign, type SplitState } from './actions'
import { errorText, quietButton, textField, labelText } from '@/app/ui'

const dangerButton = 'inline-block rounded-[3px] bg-reject px-5 py-3 font-medium text-sheet transition-colors hover:opacity-90 disabled:opacity-40'

export function DeleteCampaign({ campaignId, name, topics, videos, files }: { campaignId: string; name: string; topics: number; videos: number; files: number }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [pending, start] = useTransition()
  const [state, setState] = useState<SplitState>()
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

  if (!open) return <button className={quietButton} onClick={() => setOpen(true)}>Delete campaign</button>

  return (
    <div className="max-w-prose space-y-4 border-l-4 border-reject pl-4">
      <p>
        This deletes <strong>{name}</strong> for good: {plural(topics, 'topic')}, {plural(videos, 'video')} and {plural(files, 'file')}. This cannot be undone.
      </p>
      <div>
        <label htmlFor="confirm-name" className={labelText}>Type {name} exactly to confirm</label>
        <input id="confirm-name" className={textField} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </div>
      <div className="flex gap-3">
        <button
          disabled={pending || typed !== name}
          className={dangerButton}
          onClick={() => start(async () => setState(await deleteCampaign(campaignId, typed)))}
        >
          {pending ? 'Deleting…' : 'Delete for good'}
        </button>
        <button className={quietButton} disabled={pending} onClick={() => (setOpen(false), setTyped(''), setState(undefined))}>Cancel</button>
      </div>
      {state?.error && <p role="alert" className={errorText}>{state.error}</p>}
    </div>
  )
}
