'use server'

import { redirect } from 'next/navigation'
import { sessionClient } from '@/lib/supabase/server'

export async function signOut() {
  await (await sessionClient()).auth.signOut()
  redirect('/login')
}
