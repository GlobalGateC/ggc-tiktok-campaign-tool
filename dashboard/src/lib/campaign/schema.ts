import { z } from 'zod'
import { DEFAULT_PEOPLE_MIX, PEOPLE_MIXES } from './peopleMix'

/** The New campaign form (steps 1 to 5). Languages are limited to English and Spanish in Phase 1. */
export const campaignInput = z.object({
  name: z.string().trim().min(1, 'Give the campaign a name'),
  type: z.string().trim().min(1, 'Pick a campaign type'),
  countries: z.array(z.string().trim().min(1)).min(1, 'Select at least one country'),
  budgetUsd: z.coerce.number().positive('Enter a budget above zero'),
  objective: z.enum(['awareness', 'traffic', 'leads', 'consultations']),
  audience: z.string().trim().min(1, 'Describe who you want to reach'),
  languages: z.array(z.enum(['en', 'es'])).min(1, 'Pick at least one language'),
  peopleMix: z.enum(PEOPLE_MIXES).default(DEFAULT_PEOPLE_MIX),
})

export type CampaignInput = z.infer<typeof campaignInput>
