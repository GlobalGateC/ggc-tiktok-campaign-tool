import type { PeopleMix } from '../campaign/peopleMix'

export type Language = 'en' | 'es'

export type Objective = 'awareness' | 'traffic' | 'leads' | 'consultations'

export type Topic = { title: string; angle: string; whyNow: string }

export type VideoScript = {
  language: Language
  hook: string
  scenes: { narration: string; visual: string }[]
  caption: string
  hashtags: string[]
}

export type StrategyInput = {
  campaignType: string
  countries: string[]
  objective: Objective
  audience: string
  languages: Language[]
  brandGuide: string
  /** How many scenes show people. Left out means balanced. */
  peopleMix?: PeopleMix
}
