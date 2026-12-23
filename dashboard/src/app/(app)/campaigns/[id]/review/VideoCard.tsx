'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { approveVideo, editCaption, rejectVideo, remakeVoiceOver, retryTopic, type ReviewState } from './actions'
import { areaField, errorText, primaryButton, quietButton, textField } from '@/app/ui'

export type CardVideo = {
  id: string
  title: string
  status: 'working' | 'waiting' | 'approved' | 'rejected' | 'failed'
  caption: string
  hashtags: string[]
  videoUrl: string | null
  hasSrt: boolean
  rejectReason: string | null
  failReason: string | null
  /** The spoken lines, when the voice-over can be made again (null otherwise). */
  voice: { lines: string[]; maxWords: number } | null
  /** Set when nothing is being made because the pictures wait for the client: where to go. */
  picturesHref: string | null
}

const STATUS_TEXT: Record<CardVideo['status'], { label: string; className: string }> = {
  working: { label: 'Being made', className: 'text-steel' },
  waiting: { label: 'Waiting for your decision', className: 'text-hold font-semibold' },
  approved: { label: 'Approved', className: 'text-stamp font-semibold' },
  rejected: { label: 'Rejected', className: 'text-reject font-semibold' },
  failed: { label: 'Could not be made', className: 'text-reject font-semibold' },
}

export function VideoCard({ video }: { video: CardVideo }) {
  const [pending, start] = useTransition()
  const [message, setMessage] = useState<ReviewState>()
  const [stamping, setStamping] = useState(0)
  const [editing, setEditing] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [caption, setCaption] = useState(video.caption)
  const [reason, setReason] = useState('')
  const [editingVoice, setEditingVoice] = useState(false)
  const [lines, setLines] = useState(video.voice?.lines ?? [])
  const status = video.picturesHref ? { label: 'Waiting for you on the Pictures tab', className: 'text-hold font-semibold' } : STATUS_TEXT[video.status]

  const run = (work: () => Promise<ReviewState>, after?: (r: ReviewState) => void) =>
    start(async () => {
      const result = await work()
      setMessage(result)
      after?.(result)
    })

  return (
    <article className="grid gap-6 border-b border-rule py-8 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="relative">
        {video.videoUrl ? (
          <video src={video.videoUrl} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-[3px] bg-ink object-cover" />
        ) : (
          <div className="grid aspect-[9/16] w-full place-items-center rounded-[3px] border border-dashed border-rule text-center text-sm text-steel">
            {video.picturesHref ? 'Not being made yet.' : video.status === 'working' ? 'Being made. This takes a few minutes.' : video.status === 'failed' ? 'No video' : 'The file was deleted after the campaign ended.'}
          </div>
        )}
        {(stamping > 0 || video.status === 'approved') && (
          <span key={stamping} aria-hidden="true" className={`stamp pointer-events-none absolute left-3 top-3 text-lg ${stamping > 0 ? 'stamp-land' : ''}`}>
            Approved
          </span>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        <div>
          <h3 className="font-display text-2xl font-bold">{video.title}</h3>
          <p className={status.className}>{status.label}</p>
        </div>

        {video.picturesHref && (
          <p className="max-w-prose">
            The video is made only after you press Make the videos.{' '}
            <Link href={video.picturesHref} className="underline underline-offset-4">Go to Pictures</Link>
          </p>
        )}

        {video.status === 'failed' && video.failReason && <p className={errorText}>{video.failReason}</p>}
        {video.status === 'rejected' && video.rejectReason && <p className="text-reject">Reason: {video.rejectReason}</p>}

        {video.caption && (
          <div>
            <p className="text-sm font-medium text-steel">Caption</p>
            {editing ? (
              <textarea aria-label="Caption" value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} className={`${areaField} mt-1`} />
            ) : (
              <p className="mt-1 max-w-prose whitespace-pre-line">{video.caption}</p>
            )}
            {video.hashtags.length > 0 && <p className="mt-1 text-steel">{video.hashtags.join(' ')}</p>}
          </div>
        )}

        {editingVoice && video.voice && (
          <div className="space-y-3">
            <p className="max-w-prose text-sm text-steel">
              Change the words that are spoken. The pictures and clips stay exactly as they are, so nothing is charged by the video service. About $0.02 for the new voice. Keep each line to {video.voice.maxWords} words or fewer so it fits its 5 seconds.
            </p>
            {lines.map((line, i) => {
              const words = line.trim() ? line.trim().split(/\s+/).length : 0
              return (
                <div key={i}>
                  <label htmlFor={`vo-${video.id}-${i}`} className="text-sm font-medium text-steel">
                    Scene {i + 1} <span className={words > video.voice!.maxWords ? 'text-reject' : ''}>({words} / {video.voice!.maxWords} words)</span>
                  </label>
                  <input id={`vo-${video.id}-${i}`} value={line} onChange={(e) => setLines(lines.map((l, j) => (j === i ? e.target.value : l)))} className={textField} />
                </div>
              )
            })}
          </div>
        )}

        {rejecting && (
          <div>
            <label htmlFor={`reason-${video.id}`} className="text-sm font-medium text-steel">What should change? (optional)</label>
            <input id={`reason-${video.id}`} value={reason} onChange={(e) => setReason(e.target.value)} className={textField} />
          </div>
        )}

        {message?.error && <p role="alert" className={errorText}>{message.error}</p>}
        {message?.ok && <p role="status" className="text-stamp">{message.ok}</p>}

        <div className="flex flex-wrap items-center gap-3">
          {video.videoUrl && (video.status === 'waiting' || video.status === 'rejected') && !editing && !rejecting && !editingVoice && (
            <button
              disabled={pending}
              className={primaryButton}
              onClick={() => run(() => approveVideo(video.id), (r) => r?.ok && setStamping((n) => n + 1))}
            >
              Approve
            </button>
          )}
          {(video.status === 'waiting' || video.status === 'approved') && !rejecting && !editing && !editingVoice && (
            <button disabled={pending} className={quietButton} onClick={() => setRejecting(true)}>Reject</button>
          )}
          {rejecting && (
            <>
              <button
                disabled={pending}
                className={primaryButton}
                onClick={() => run(() => rejectVideo(video.id, reason), (r) => r?.ok && setRejecting(false))}
              >
                Confirm reject
              </button>
              <button className={quietButton} onClick={() => setRejecting(false)}>Cancel</button>
            </>
          )}
          {video.caption && !rejecting && !editingVoice && video.status !== 'working' && video.status !== 'failed' && (
            editing ? (
              <>
                <button disabled={pending} className={primaryButton} onClick={() => run(() => editCaption(video.id, caption), (r) => r?.ok && setEditing(false))}>
                  Save caption
                </button>
                <button className={quietButton} onClick={() => (setCaption(video.caption), setEditing(false))}>Cancel</button>
              </>
            ) : (
              <button disabled={pending} className={quietButton} onClick={() => setEditing(true)}>Edit caption</button>
            )
          )}
          {video.voice && !rejecting && !editing && video.status !== 'working' && (
            editingVoice ? (
              <>
                <button disabled={pending} className={primaryButton} onClick={() => run(() => remakeVoiceOver(video.id, lines), (r) => r?.ok && setEditingVoice(false))}>
                  Re-make the audio
                </button>
                <button className={quietButton} onClick={() => (setLines(video.voice!.lines), setEditingVoice(false))}>Cancel</button>
              </>
            ) : (
              <button disabled={pending} className={quietButton} onClick={() => (setLines(video.voice!.lines), setEditingVoice(true))}>Edit voice-over</button>
            )
          )}
          {video.status === 'failed' && (
            <button disabled={pending} className={primaryButton} onClick={() => run(() => retryTopic(video.id))}>Make again</button>
          )}
        </div>

        {video.status === 'approved' && video.videoUrl && (
          <p className="text-sm">
            <a href={`/api/videos/${video.id}/download`} className="font-semibold underline underline-offset-4">Download video</a>
            {video.hasSrt && (
              <>
                {' '}and{' '}
                <a href={`/api/videos/${video.id}/download?file=srt`} className="underline underline-offset-4">subtitle file</a>
              </>
            )}
            <span className="block text-steel">When you post it, switch on TikTok&apos;s AI-generated content label.</span>
          </p>
        )}
      </div>
    </article>
  )
}
