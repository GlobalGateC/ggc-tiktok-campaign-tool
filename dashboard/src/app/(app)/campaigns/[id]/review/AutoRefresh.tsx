'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** While videos are still being made, reload the list every 15 seconds so they appear by themselves. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => router.refresh(), 15_000)
    return () => clearInterval(timer)
  }, [active, router])
  return null
}
