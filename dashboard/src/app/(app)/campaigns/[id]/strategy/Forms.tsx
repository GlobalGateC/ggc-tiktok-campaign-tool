'use client'

import { useActionState, useTransition, useState } from 'react'
import { generateStrategyAction, pickTopicsAction, type SplitState } from '../actions'
import { errorText, okText, primaryButton, quietButton } from '@/app/ui'
import { MAX_COMBINED } from '@/lib/scripts/combineTopics'

export function GenerateButton({ campaignId, label }: { campaignId: string; label: string }) {
  const [pending, start] = useTransition()
  const [state, setState] = useState<SplitState>()
  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={pending}
        className={label.startsWith('Suggest') ? primaryButton : quietButton}
        onClick={() => start(async () => setState(await generateStrategyAction(campaignId)))}
      >
        {pending ? 'Thinking up topics…' : label}
      </button>
      {state?.error && <p role="alert" className={errorText}>{state.error}</p>}
    </div>
  )
}

export type TopicRow = { id: string; title: string; angle: string; whyNow: string }

export function PickForm({ campaignId, topics }: { campaignId: string; topics: TopicRow[] }) {
  const [state, action, pending] = useActionState<SplitState, FormData>(pickTopicsAction.bind(null, campaignId), undefined)
  const [count, setCount] = useState(0)
  return (
    <form action={action} onChange={(e) => setCount(new FormData(e.currentTarget).getAll('topicId').length)}>
      <ul className="border-t-2 border-ink">
        {topics.map((t) => (
          <li key={t.id} className="border-b border-rule">
            <label className="flex cursor-pointer gap-4 py-5">
              <input type="checkbox" name="topicId" value={t.id} className="mt-1.5 size-5 shrink-0 accent-ink" />
              <span>
                <span className="block font-display text-xl font-bold">{t.title}</span>
                <span className="mt-1 block max-w-prose">{t.angle}</span>
                <span className="mt-1 block max-w-prose text-steel">Why now: {t.whyNow}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-8 space-y-4">
        {state?.error && <p role="alert" className={errorText}>{state.error}</p>}
        {state?.ok && <p role="status" className={okText}>{state.ok}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending || count === 0} className={primaryButton}>
            {pending ? 'Writing the scripts…' : count === 0 ? 'Write scripts' : `Write ${count} script${count === 1 ? '' : 's'}`}
          </button>
          <button name="intent" value="combine" disabled={pending || count < 2 || count > MAX_COMBINED} className={quietButton}>
            Combine into 1 script
          </button>
        </div>
        <p className="text-sm text-steel">Combine joins 2 or {MAX_COMBINED} ideas into one 30 second video. Two works best.</p>
        <p className="text-sm text-steel">Next you read and approve each script on the Scripts tab. Writing scripts costs almost nothing. Pictures are made when you approve a script, and the videos only after you approve the pictures.</p>
      </div>
    </form>
  )
}
