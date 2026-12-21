'use client'

import { useActionState, useState, useTransition } from 'react'
import { approveTopic, regenerateScripts, type ScriptState } from './actions'
import { areaField, errorText, labelText, okText, primaryButton, quietButton } from '@/app/ui'
import { wordCount } from '@/lib/scripts/scriptEdit'
import type { Language, VideoScript } from '@/lib/ai/types'

export type TopicDraft = {
  topicId: string
  title: string
  angle: string
  scripts: { language: Language; name: string; script: VideoScript }[]
}

function Line({ language, index, initial, visual }: { language: Language; index: number; initial: string; visual?: string }) {
  const [text, setText] = useState(initial)
  const [shows, setShows] = useState(visual ?? '')
  const words = wordCount(text)
  const long = words > 15
  return (
    <div className="mt-5">
      <label htmlFor={`n-${language}-${index}`} className={labelText}>Scene {index + 1}: what the voice says</label>
      <textarea id={`n-${language}-${index}`} name={`narration-${language}-${index}`} value={text} onChange={(e) => setText(e.target.value)} rows={2} className={`${areaField} mt-1`} />
      <p className={`mt-1 text-sm ${long ? 'text-hold' : 'text-steel'}`}>
        {words} word{words === 1 ? '' : 's'}. About 12 fits a 5 second scene{long ? '. A longer line is sped up, so it may sound rushed.' : '.'}
      </p>
      {visual !== undefined && (
        <>
          <label htmlFor={`v-${index}`} className={`${labelText} mt-3 block`}>Scene {index + 1}: what the picture shows (used for every language)</label>
          <textarea id={`v-${index}`} name={`visual-${index}`} value={shows} onChange={(e) => setShows(e.target.value)} rows={4} className={`${areaField} mt-1`} />
        </>
      )}
    </div>
  )
}

export function ScriptEditor({ campaignId, draft }: { campaignId: string; draft: TopicDraft }) {
  const [state, action, pending] = useActionState<ScriptState, FormData>(approveTopic.bind(null, campaignId, draft.topicId), undefined)
  const [rewriting, startRewrite] = useTransition()
  const [rewriteState, setRewriteState] = useState<ScriptState>()
  // The fields restart whenever the text from the server changes (a new script was written or changes were saved).
  const contentKey = draft.scripts.map((s) => `${s.script.caption}|${s.script.scenes.map((x) => `${x.narration}|${x.visual}`).join('|')}`).join('||')
  // The pictures are made from the English descriptions, or from the only language there is.
  const pictureLanguage = (draft.scripts.find((s) => s.language === 'en') ?? draft.scripts[0])?.language
  const shown = rewriteState ?? state
  const busy = pending || rewriting

  return (
    <section aria-labelledby={`t-${draft.topicId}`} className="border-t-2 border-ink pt-6">
      <h2 id={`t-${draft.topicId}`} className="font-display text-2xl font-bold">{draft.title}</h2>
      <p className="mt-1 max-w-prose text-steel">{draft.angle}</p>

      <form action={action} key={contentKey} onSubmit={() => setRewriteState(undefined)}>
        {draft.scripts.map(({ language, name, script }) => (
          <fieldset key={language} className="mt-8">
            <legend className="font-display text-xl font-bold">{name}</legend>
            {script.scenes.map((scene, i) => (
              <Line key={i} language={language} index={i} initial={scene.narration} visual={language === pictureLanguage ? scene.visual : undefined} />
            ))}
            <div className="mt-5">
              <label htmlFor={`c-${language}`} className={labelText}>Caption for TikTok</label>
              <textarea id={`c-${language}`} name={`caption-${language}`} defaultValue={script.caption} rows={3} className={`${areaField} mt-1`} />
            </div>
          </fieldset>
        ))}

        <div className="mt-8 space-y-4">
          {shown?.error && <p role="alert" className={errorText}>{shown.error}</p>}
          {shown?.ok && <p role="status" className={okText}>{shown.ok}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button name="intent" value="approve" disabled={busy} className={primaryButton}>
              {pending ? 'Working…' : 'Approve and make images'}
            </button>
            <button name="intent" value="save" disabled={busy} className={quietButton}>Save changes</button>
            <button
              type="button"
              disabled={busy}
              className={quietButton}
              onClick={() =>
                startRewrite(async () => {
                  const r = await regenerateScripts(campaignId, draft.topicId)
                  setRewriteState(r)
                })
              }
            >
              {rewriting ? 'Writing…' : 'Write a new script'}
            </button>
          </div>
          <p className="text-sm text-steel">
            Approving makes the 6 pictures for this topic first, which costs about $0.70. You look at the pictures on the Pictures tab, and the videos (about $8 more, a 30 second video in each language) are made only after you approve them. You still review every finished video before anything is posted.
          </p>
        </div>
      </form>
    </section>
  )
}
