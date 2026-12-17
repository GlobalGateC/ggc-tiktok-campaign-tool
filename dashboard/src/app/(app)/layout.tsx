import type { ReactNode } from 'react'
import { getTeamUser } from '@/lib/supabase/server'
import { signOut } from './actions'
import { NavLink } from './NavLink'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getTeamUser()

  // The proxy guarantees a session here, so no team member means a signed-in person who was never added.
  if (!user) {
    return (
      <main className="mx-auto max-w-lg px-8 py-24">
        <h1 className="font-display text-3xl font-bold">You&apos;re signed in, but not on the team yet</h1>
        <p className="mt-4 text-steel">Ask your administrator to add your email to the team, then sign in again.</p>
        <form action={signOut} className="mt-8">
          <button className="rounded-[3px] bg-ink px-5 py-3 font-medium text-sheet hover:bg-[#1d3556]">Sign out</button>
        </form>
      </main>
    )
  }

  return (
    <div className="grid min-h-screen md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="flex flex-col border-b border-rule bg-sheet md:border-b-0 md:border-r">
        <div className="px-6 pb-6 pt-8">
          <p className="font-display text-xl font-bold">Campaign Tool</p>
          <p className="text-sm text-steel">Global Gate Consulting</p>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto md:block md:flex-1">
          <NavLink href="/campaigns" exact>
            Campaigns
          </NavLink>
          <NavLink href="/campaigns/new">New campaign</NavLink>
          <NavLink href="/settings">Settings</NavLink>
        </nav>
        <div className="border-t border-rule px-6 py-5 text-sm">
          <p className="truncate font-medium">{user.email}</p>
          <p className="text-steel">{user.role === 'admin' ? 'Administrator' : 'Approver'}</p>
          <form action={signOut} className="mt-3">
            <button className="text-steel underline underline-offset-4 hover:text-ink">Sign out</button>
          </form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <main className="min-w-0 flex-1 px-6 py-10 md:px-12">{children}</main>
        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-rule px-6 py-5 md:px-12">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/GlobalGate_logo_horizontal_color.svg" alt="Global Gate Consulting" className="h-16 w-auto" />
          <a href="https://globalgateconsulting.com" target="_blank" rel="noreferrer" className="text-sm text-steel underline underline-offset-4 hover:text-ink">
            globalgateconsulting.com
          </a>
        </footer>
      </div>
    </div>
  )
}
