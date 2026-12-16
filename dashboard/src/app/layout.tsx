import './globals.css'
import type { Metadata } from 'next'
import { Bricolage_Grotesque, Public_Sans } from 'next/font/google'
import type { ReactNode } from 'react'

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-bricolage', weight: ['500', '700'] })
const publicSans = Public_Sans({ subsets: ['latin'], variable: '--font-public' })

export const metadata: Metadata = {
  title: 'Campaign Tool | Global Gate Consulting',
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${publicSans.variable}`}>
      <body>{children}</body>
    </html>
  )
}
