'use client'

import { useActionState } from 'react'
import { signIn, type SignInState } from './actions'

const field =
  'block w-full border-0 border-b-2 border-rule bg-transparent px-0 pb-2 pt-1 text-lg text-ink placeholder:text-steel/60 focus:border-ink focus:outline-none'

export function LoginForm() {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, undefined)

  return (
    <form action={action} className="space-y-8" noValidate>
      <div>
        <label htmlFor="email" className="text-sm font-medium text-steel">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required defaultValue={state?.email ?? ''} className={field} />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-medium text-steel">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={field} />
      </div>

      {state?.error && (
        <p role="alert" className="border-l-4 border-reject pl-3 text-reject">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-[3px] bg-ink px-5 py-3 text-base font-medium text-sheet transition-colors hover:bg-[#1d3556] disabled:opacity-60"
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  )
}
