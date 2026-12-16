'use client'

import { useActionState, useState } from 'react'
import { saveBudgetSplit, type SplitState } from './actions'
import { errorText, okText, primaryButton } from '@/app/ui'

type Row = { region: string; amountUsd: number; reason: string }
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

export function BudgetSplitForm({ campaignId, budget, rows }: { campaignId: string; budget: number; rows: Row[] }) {
  const [state, action, pending] = useActionState<SplitState, FormData>(saveBudgetSplit.bind(null, campaignId), undefined)
  const [amounts, setAmounts] = useState(rows.map((r) => String(r.amountUsd)))
  const total = Math.round(amounts.reduce((s, a) => s + (Number(a) || 0), 0) * 100) / 100
  const left = Math.round((budget - total) * 100) / 100

  return (
    <form action={action}>
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-rule text-sm text-steel">
            <th scope="col" className="py-3 pr-4 font-medium">Region</th>
            <th scope="col" className="py-3 pr-4 font-medium">Why</th>
            <th scope="col" className="py-3 text-right font-medium">Amount (USD)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.region} className="border-b border-rule align-top">
              <th scope="row" className="py-3 pr-4 font-semibold">{r.region}</th>
              <td className="py-3 pr-4 text-steel">{r.reason}</td>
              <td className="py-3 text-right">
                <input
                  name={`amount-${i}`}
                  aria-label={`Amount for ${r.region}`}
                  inputMode="decimal"
                  value={amounts[i]}
                  onChange={(e) => setAmounts(amounts.map((a, j) => (j === i ? e.target.value : a)))}
                  className="w-28 border-0 border-b-2 border-rule bg-transparent text-right tabular-nums focus:border-ink focus:outline-none"
                />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2} className="py-3 pr-4 font-semibold">Total of {usd(budget)}</td>
            <td className={`py-3 text-right tabular-nums ${left === 0 ? 'text-stamp' : 'text-hold'}`}>
              {left === 0 ? 'Adds up' : left > 0 ? `${usd(left)} left to place` : `${usd(-left)} over`}
            </td>
          </tr>
        </tfoot>
      </table>
      <div className="mt-6 space-y-4">
        {state?.error && <p role="alert" className={errorText}>{state.error}</p>}
        {state?.ok && <p role="status" className={okText}>{state.ok}</p>}
        <button disabled={pending || left !== 0} className={primaryButton}>{pending ? 'Saving…' : 'Save split'}</button>
      </div>
    </form>
  )
}
