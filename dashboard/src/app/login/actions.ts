'use server'

import { redirect } from 'next/navigation'
import { sessionClient } from '@/lib/supabase/server'

export type SignInState = { error?: string; email?: string } | undefined

export async function signIn(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  if (!email || !password) return { error: 'Enter your email and your password.', email }

  const { error } = await (await sessionClient()).auth.signInWithPassword({ email, password })
  // One message for every failure, so the page never reveals which emails have an account.
  if (error) return { error: "That email and password don't match. Check them and try again.", email }

  redirect('/campaigns')
}
