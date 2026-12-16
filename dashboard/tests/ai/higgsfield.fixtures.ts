// Shapes copied from the official docs (docs.higgsfield.ai, read 2026-12-16):
// models/seedance-2-5/image-to-video, concepts/polling, concepts/errors, concepts/billing-and-retention.
export const accepted = {
  status: 'queued',
  request_id: 'req-123',
  status_url: 'https://api.higgsfield.ai/requests/req-123/status',
  cancel_url: 'https://api.higgsfield.ai/requests/req-123/cancel',
}
export const queued = { status: 'queued', request_id: 'req-123' }
export const inProgress = { status: 'in_progress', request_id: 'req-123' }
export const completed = { status: 'completed', request_id: 'req-123', video: { url: 'https://cdn.example.com/out.mp4' } }
export const failed = { status: 'failed', request_id: 'req-123', error: 'Generation failed' }
export const nsfw = { status: 'nsfw', request_id: 'req-123' }
export const canceled = { status: 'canceled', request_id: 'req-123' }
export const estimate = { usd: '0.094' }
export const invalidCredentials = { detail: 'Invalid credentials' }
export const insufficientBalance = { detail: 'Insufficient balance' }
// Recorded from the real API on 2026-12-16 (POST /estimate/bytedance/seedance-2.5/image-to-video).
export const estimateDescription = {
  type: 'description',
  pricing_description:
    'Standard self-serve rates in USD per video second: 480p: $0.1177; 720p: $0.2647; 1080p: $0.6518, 4K: $1.1052. Total price = selected rate × output duration in seconds.',
}
