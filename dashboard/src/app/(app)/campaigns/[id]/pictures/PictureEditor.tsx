'use client'

import { useRef, useState, useTransition } from 'react'
import {
  approveAllPicturesAction, backToScriptAction, makeNewPictureAction, makeNewSetAction, restorePictureAction, setPictureApprovedAction,
  startVideosAction, uploadPictureAction, type PictureState,
} from './actions'
import { areaField, errorText, labelText, okText, primaryButton, quietButton } from '@/app/ui'

export type PictureTopic = {
  /** An end card file is saved, so it is shown as the last card. */
  endCard?: boolean
  topicId: string
  title: string
  scenes: { url: string; approved: boolean; hasEarlier: boolean; description: string; lines: { language: string; text: string }[] }[]
}

const LANGUAGE: Record<string, string> = { en: 'English', es: 'Spanish' }

/** Shrinks a big photo in the browser so it uploads fast. The server then crops it to vertical. */
async function shrink(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  if (!blob) throw new Error('shrink')
  return new File([blob], 'picture.jpg', { type: 'image/jpeg' })
}

function Scene({ campaignId, topicId, index, scene, busy, run }: {
  campaignId: string; topicId: string; index: number; scene: PictureTopic['scenes'][number]; busy: boolean
  run: (work: () => Promise<PictureState | void>) => void
}) {
  const [description, setDescription] = useState(scene.description)
  const fileInput = useRef<HTMLInputElement>(null)
  return (
    <li className="grid gap-5 border-b border-rule py-6 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={scene.url} alt={`Scene ${index + 1}`} className="aspect-[9/16] w-full rounded-[3px] border border-rule object-cover" />
        {scene.approved && <span className="absolute left-2 top-2 rounded-[3px] bg-stamp px-2 py-0.5 text-sm font-semibold text-sheet">Approved</span>}
      </div>
      <div>
        <p className="font-display text-xl font-bold">Scene {index + 1}</p>
        {scene.lines.map((l) => (
          <p key={l.language} className="mt-1 max-w-prose text-steel"><span className="font-medium text-ink">{LANGUAGE[l.language] ?? l.language}:</span> {l.text}</p>
        ))}
        <label htmlFor={`d-${topicId}-${index}`} className={`${labelText} mt-4 block`}>What this scene shows (change it, then ask for a new picture)</label>
        <textarea id={`d-${topicId}-${index}`} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={`${areaField} mt-1`} />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button disabled={busy} className={scene.approved ? quietButton : primaryButton} onClick={() => run(() => setPictureApprovedAction(campaignId, topicId, index, !scene.approved))}>
            {scene.approved ? 'Remove approval' : 'Approve this picture'}
          </button>
          <button disabled={busy} className={quietButton} onClick={() => run(() => makeNewPictureAction(campaignId, topicId, index, description))}>Make a new picture (about $0.12)</button>
          <button disabled={busy} className={quietButton} onClick={() => fileInput.current?.click()}>Upload my own</button>
          {scene.hasEarlier && <button disabled={busy} className={quietButton} onClick={() => run(() => restorePictureAction(campaignId, topicId, index))}>Go back to the earlier picture</button>}
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              run(async () => {
                let small: File
                try {
                  small = await shrink(file)
                } catch {
                  return { error: 'That file could not be opened. Use a JPG or PNG picture.' }
                }
                const form = new FormData()
                form.set('file', small)
                return uploadPictureAction(campaignId, topicId, index, form)
              })
            }}
          />
        </div>
      </div>
    </li>
  )
}

export function PictureEditor({ campaignId, topic }: { campaignId: string; topic: PictureTopic }) {
  const [pending, start] = useTransition()
  const [state, setState] = useState<PictureState>()
  const run = (work: () => Promise<PictureState | void>) => start(async () => setState((await work()) ?? undefined))
  const all = topic.scenes.length > 0 && topic.scenes.every((s) => s.approved)
  const left = topic.scenes.filter((s) => !s.approved).length

  return (
    <section aria-labelledby={`p-${topic.topicId}`} className="border-t-2 border-ink pt-6">
      <h2 id={`p-${topic.topicId}`} className="font-display text-2xl font-bold">{topic.title}</h2>

      <details className="mt-4 max-w-prose rounded-[3px] border border-rule p-4">
        <summary className="cursor-pointer font-medium">Before you upload your own picture: what works and what does not</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-steel">
          <li>JPG or PNG only, under 4 MB. A vertical picture works best. Any other shape is cropped from the middle.</li>
          <li>Use a sharp, well lit picture, at least 720 pixels wide.</li>
          <li>No text, logos, watermarks or numbers in the picture. They come out distorted in the video.</li>
          <li>Use only pictures you own or have permission to use.</li>
          <li>The video service may refuse real, recognizable faces, branded or copyrighted material, and anything violent or adult. If it refuses, that video fails and you can make it again with a different picture.</li>
          <li>If you replace picture 1, the other pictures keep the old look. Ask for new ones to match, or use Make a whole new set.</li>
          <li>When you post, the TikTok label for AI-generated content still applies.</li>
        </ul>
      </details>

      <ul className="mt-4">
        {topic.scenes.map((scene, i) => (
          <Scene key={`${i}-${scene.url}`} campaignId={campaignId} topicId={topic.topicId} index={i} scene={scene} busy={pending} run={run} />
        ))}
      </ul>

      {topic.endCard && (
        <div className="grid gap-5 border-b border-rule py-6 sm:grid-cols-[13rem_minmax(0,1fr)]">
          <img src="/api/endtag" alt="The end card shown at the end of every video" className="aspect-[9/16] w-52 rounded-[3px] border border-rule object-cover" />
          <div>
            <p className="font-semibold">End card (always the same)</p>
            <p className="mt-1 max-w-prose text-steel">After the last scene, every video closes with this card for 4 seconds. It is added automatically, so there is nothing to approve. To change it, replace the file endtag.png in the app.</p>
          </div>
        </div>
      )}

      <div className="mt-8 space-y-4">
        {state?.error && <p role="alert" className={errorText}>{state.error}</p>}
        {state?.ok && <p role="status" className={okText}>{state.ok}</p>}
        {pending && <p role="status" className="text-steel">Working. A new picture takes about 20 seconds.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending || !all} className={primaryButton} onClick={() => run(() => startVideosAction(campaignId, topic.topicId))}>Make the videos</button>
          <button disabled={pending || all} className={quietButton} onClick={() => run(() => approveAllPicturesAction(campaignId, topic.topicId))}>Approve all</button>
          <button disabled={pending} className={quietButton} onClick={() => run(() => makeNewSetAction(campaignId, topic.topicId))}>Make a whole new set (about $0.70)</button>
          <button disabled={pending} className={quietButton} onClick={() => run(() => backToScriptAction(campaignId, topic.topicId))}>Back to the script</button>
        </div>
        <p className="text-sm text-steel">
          {all ? 'Making the videos costs real money, about $8 for this topic. You still review every finished video before anything is posted.' : `${left} picture${left === 1 ? '' : 's'} still to approve.`}
        </p>
      </div>
    </section>
  )
}
