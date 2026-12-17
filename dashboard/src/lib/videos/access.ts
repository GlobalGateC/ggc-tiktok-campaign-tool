export type VideoStatus = 'script' | 'working' | 'waiting' | 'approved' | 'rejected' | 'failed'
export type Role = 'admin' | 'approver'

const ROLES: readonly string[] = ['admin', 'approver']

/**
 * The one rule behind every download: the video is approved and a team member is signed in.
 * Every download route calls this, so the rule cannot be bypassed by guessing a URL.
 */
export function canDownload(video: { status: VideoStatus }, user: { role: Role } | null): boolean {
  return video.status === 'approved' && user !== null && ROLES.includes(user.role)
}

/** Any edit to a decided video needs a new decision. */
export function afterEdit(video: { status: VideoStatus }): VideoStatus {
  return video.status === 'approved' || video.status === 'rejected' ? 'waiting' : video.status
}

/** The new status after an approve or reject click, or null when that click is not allowed for this video. */
export function decide(video: { status: VideoStatus }, action: 'approve' | 'reject'): VideoStatus | null {
  if (video.status === 'script' || video.status === 'working' || video.status === 'failed') return null
  if (action === 'approve') return video.status === 'approved' ? null : 'approved'
  return video.status === 'rejected' ? null : 'rejected'
}

/** A caption can be edited once the video is made. */
export function canEditCaption(video: { status: VideoStatus }): boolean {
  return video.status === 'waiting' || video.status === 'approved' || video.status === 'rejected'
}
