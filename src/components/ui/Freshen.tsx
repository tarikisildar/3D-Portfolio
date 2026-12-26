'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Milliseconds a page may be old; the same five minutes as its `revalidate`. */
const FRESH_FOR = 300_000
/** When to look for the new copy, which takes a moment to be made. */
const LOOKS = [3500, 9000]

/**
 * Posts are written in Drive, and a finished page is only made anew after
 * somebody has asked for it: whoever comes first after a quiet week gets last
 * week's copy. Their visit has set the new one going, so this fetches it as
 * soon as it is there. Where they have scrolled to and what they have open
 * stays as it is.
 *
 * While developing it looks again whenever the tab is come back to, so a post
 * can be written in one tab and read in the other.
 */
export function Freshen({ madeAt }: { madeAt: number }) {
  const router = useRouter()
  useEffect(() => {
    if (Date.now() - madeAt < FRESH_FOR) return
    // Stops by itself: with the new copy comes a new time.
    const timers = LOOKS.map((wait) => window.setTimeout(() => router.refresh(), wait))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [madeAt, router])
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    const look = () => {
      if (!document.hidden) router.refresh()
    }
    document.addEventListener('visibilitychange', look)
    window.addEventListener('focus', look)
    return () => {
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('focus', look)
    }
  }, [router])
  return null
}
