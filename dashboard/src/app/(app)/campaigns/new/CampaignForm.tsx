'use client'

import { useActionState } from 'react'
import { createCampaign, type NewCampaignState } from './actions'
import { DEFAULT_PEOPLE_MIX, PEOPLE_MIXES, PEOPLE_MIX_LABELS } from '@/lib/campaign/peopleMix'
import { REGIONS, REGION_ORDER } from '@/lib/campaign/regions'
import { areaField, errorText, labelText, primaryButton, textField } from '@/app/ui'

const TYPES = ['Brand awareness', 'Lead generation', 'Webinar or event', 'Service promotion']
const OBJECTIVES = [
  ['awareness', 'Awareness: more people know us'],
  ['traffic', 'Traffic: visits to our website'],
  ['leads', 'Leads: people who leave their details'],
  ['consultations', 'Consultations: people who book a call'],
]

function FieldError({ message }: { message?: string }) {
  return message ? <p role="alert" className="mt-2 text-sm text-reject">{message}</p> : null
}

export function CampaignForm() {
  const [state, action, pending] = useActionState<NewCampaignState | undefined, FormData>(createCampaign, undefined)
  const v = state?.values
  const e = state?.fieldErrors ?? {}

  return (
    <form action={action} className="max-w-3xl space-y-10" noValidate>
      <div>
        <label htmlFor="name" className={labelText}>Campaign name</label>
        <input id="name" name="name" defaultValue={v?.name} className={textField} />
        <FieldError message={e.name} />
      </div>

      <div className="grid gap-10 sm:grid-cols-2">
        <div>
          <label htmlFor="type" className={labelText}>Campaign type</label>
          <select id="type" name="type" defaultValue={v?.type || TYPES[0]} className={textField}>
            {TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <FieldError message={e.type} />
        </div>
        <div>
          <label htmlFor="objective" className={labelText}>Goal</label>
          <select id="objective" name="objective" defaultValue={v?.objective || 'awareness'} className={textField}>
            {OBJECTIVES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <FieldError message={e.objective} />
        </div>
      </div>

      <fieldset>
        <legend className={labelText}>Countries</legend>
        <div className="mt-3 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {REGION_ORDER.map((region) => (
            <div key={region}>
              <p className="border-b border-rule pb-1 font-semibold">{region}</p>
              <ul className="mt-2 grid grid-cols-2 gap-x-4">
                {REGIONS[region].countries.map((country) => (
                  <li key={country}>
                    <label className="flex items-center gap-2 py-1">
                      <input type="checkbox" name="countries" value={country} defaultChecked={v?.countries.includes(country)} className="size-4 accent-ink" />
                      {country}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <FieldError message={e.countries} />
      </fieldset>

      <div>
        <label htmlFor="budgetUsd" className={labelText}>Total TikTok ad budget in US dollars</label>
        <input id="budgetUsd" name="budgetUsd" inputMode="decimal" defaultValue={v?.budgetUsd} className={`${textField} max-w-xs`} />
        <p className="mt-1 text-sm text-steel">What you plan to spend promoting this campaign on TikTok. The tool uses it to suggest a split by country. It does not spend anything.</p>
        <FieldError message={e.budgetUsd} />
      </div>

      <div>
        <label htmlFor="audience" className={labelText}>Who do you want to reach?</label>
        <textarea id="audience" name="audience" rows={4} defaultValue={v?.audience} className={areaField} placeholder="For example: owners of small import businesses in the US and Mexico who need help with customs rules." />
        <FieldError message={e.audience} />
      </div>

      <div>
        <label htmlFor="peopleMix" className={labelText}>People in the videos</label>
        <select id="peopleMix" name="peopleMix" defaultValue={v?.peopleMix || DEFAULT_PEOPLE_MIX} className={textField}>
          {PEOPLE_MIXES.map((m) => <option key={m} value={m}>{PEOPLE_MIX_LABELS[m]}</option>)}
        </select>
        <p className="mt-2 text-sm text-steel">Each video has 6 scenes. This sets how many of them show people.</p>
        <FieldError message={e.peopleMix} />
      </div>

      <fieldset>
        <legend className={labelText}>Video languages</legend>
        <div className="mt-2 flex gap-8">
          {[['en', 'English'], ['es', 'Spanish']].map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 py-1">
              <input type="checkbox" name="languages" value={value} defaultChecked={v ? v.languages.includes(value) : true} className="size-4 accent-ink" />
              {label}
            </label>
          ))}
        </div>
        <FieldError message={e.languages} />
      </fieldset>

      {state?.error && <p role="alert" className={errorText}>{state.error}</p>}
      <button disabled={pending} className={primaryButton}>{pending ? 'Saving…' : 'Create campaign'}</button>
    </form>
  )
}
