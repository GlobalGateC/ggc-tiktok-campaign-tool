import { pcmToWav } from '../media/wav'
import { execFileSync } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'
import type { Providers } from '../pipeline/providers'
import type { Language, Topic, VideoScript } from './types'

const FF = ffmpegStatic as string
const run = (args: string[]) => new Uint8Array(execFileSync(FF, ['-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 100_000_000 }))

const SCRIPTS: Record<Language, Pick<VideoScript, 'hook' | 'caption' | 'hashtags'> & { narrations: string[] }> = {
  en: {
    hook: 'The rules just changed',
    narrations: ['New tariff rules start on Friday.', 'Many importers are not ready yet.', 'Check your shipments and your costs this week.', 'Look at which products are affected.', 'Plan your orders before the date.', 'Talk to an expert before Friday.'],
    caption: 'New tariff rules start Friday. Talk to an expert about your case. This video is informational, not legal advice.',
    hashtags: ['#tariffs', '#importing'],
  },
  es: {
    hook: 'Las reglas acaban de cambiar',
    narrations: ['Las nuevas reglas de aranceles empiezan el viernes.', 'Muchos importadores aún no están listos.', '¿Qué cambió? Revisa tus envíos y tus costos esta semana.', 'Mira qué productos se ven afectados.', 'Planea tus pedidos antes de la fecha.', 'Habla con un experto antes del viernes, señor Núñez.'],
    caption: 'Las nuevas reglas de aranceles empiezan el viernes. Habla con un experto sobre tu caso. Este video es informativo.',
    hashtags: ['#aranceles', '#importaciones'],
  },
}

export type StubOptions = {
  imageUsd?: number
  clipUsd?: number
  speechUsd?: number
  /** 1-based number of the clip that should fail, for testing. */
  failClip?: number
}

/** Fake providers: no network, no cost (unless prices are set for testing). Used by `--dry` and by tests. */
export function stubProviders(o: StubOptions = {}): Providers {
  const polls = new Map<string, number>()
  let started = 0
  return {
    script: async (topic, language) => {
      const s = SCRIPTS[language]
      return {
        language,
        hook: s.hook,
        scenes: s.narrations.map((narration, i) => ({ narration, visual: `Scene ${i + 1} for ${topic.title}` })),
        caption: s.caption,
        hashtags: s.hashtags,
      }
    },
    image: async () => ({
      bytes: run(['-f', 'lavfi', '-i', 'color=c=0x1e3a5f:s=720x1280:d=1', '-frames:v', '1', '-f', 'mjpeg', '-']),
      mimeType: 'image/jpeg',
    }),
    imageUsd: o.imageUsd ?? 0,
    // A soft tone about as long as a person would take to read each sentence, with a short pause between sentences,
    // so the timing logic and the cutting of a whole script at its pauses are exercised.
    speech: async (text) => {
      const rate = 24000
      const burst = (sec: number) => Int16Array.from({ length: Math.round(sec * rate) }, (_, i) => Math.round(2000 * Math.sin((2 * Math.PI * 180 * i) / rate)))
      const gap = new Int16Array(Math.round(0.4 * rate))
      const parts = text.split(/(?<=[.!?])\s+/).filter(Boolean).flatMap((sentence, i) => [...(i > 0 ? [gap] : []), burst(Math.max(1, sentence.split(/\s+/).length * 0.3))])
      const all = new Int16Array(parts.reduce((n, x) => n + x.length, 0))
      let at = 0
      for (const x of parts) (all.set(x, at), (at += x.length))
      return pcmToWav(new Uint8Array(all.buffer), rate)
    },
    speechUsd: o.speechUsd ?? 0,
    publicUrl: async (filePath) => `stub://${filePath}`,
    estimateClip: async () => o.clipUsd ?? 0,
    startClip: async () => {
      started += 1
      return { requestId: `stub-${started}` }
    },
    getClip: async (id) => {
      const n = (polls.get(id) ?? 0) + 1
      polls.set(id, n)
      if (n < 2) return { status: 'running' }
      const index = Number(id.replace('stub-', ''))
      if (o.failClip === index) return { status: 'failed', error: 'Stub failure' }
      return { status: 'done', videoUrl: `stub://clip-${index}` }
    },
    fetchClip: async () =>
      run(['-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=24:duration=5', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', '-']),
    sleep: async () => {},
  }
}

/** Placeholder topics for AI_MODE=stub, so the whole dashboard can be tried without paying for anything. */
export function stubTopics(): Topic[] {
  return [
    ['New US tariff rules', 'Explain what changes for small importers', 'The rules start this month'],
    ['Customs paperwork mistakes', 'Three errors that delay a shipment', 'Port delays are common in this season'],
    ['Do you need a customs broker?', 'A simple way to decide', 'More small businesses are importing for the first time'],
    ['Importing from Mexico', 'What the USMCA means for your costs', 'Cross-border trade is growing'],
    ['Shipping costs and duties', 'How the total landed cost is built', 'Budgets are being planned for next year'],
  ].map(([title, angle, whyNow]) => ({ title, angle, whyNow }))
}
