'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

export function NavLink({ href, children, exact = false }: { href: string; children: ReactNode; exact?: boolean }) {
  const path = usePathname()
  const active = exact ? path === href : path === href || path.startsWith(`${href}/`)
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`block border-l-[3px] py-2 pl-4 pr-3 text-[0.97rem] transition-colors ${
        active ? 'border-ink bg-fog font-semibold text-ink' : 'border-transparent text-steel hover:text-ink'
      }`}
    >
      {children}
    </Link>
  )
}
