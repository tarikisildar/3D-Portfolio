'use client'

import { useCallback } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Navigate in a way that shows the room doing it.
 *
 * Clicking something far down the page used to swap the content underneath
 * you while the camera moved on a stage you had scrolled away from, so the
 * one piece of the site that explains where you are going happened off
 * screen. This plays it as a short sequence instead: up to the stage, change
 * page as the camera sets off, and down to what was clicked while it is still
 * landing.
 *
 * It takes about a second and never holds anyone: the first wheel, touch or
 * key press goes straight to the end. Going back returns to where the click
 * was made, not to the top the sequence left behind.
 *
 * `focus` is an element id, or a function returning the element to settle on
 * (it is polled for, since the destination page renders after navigating).
 * With reduced motion it navigates and jumps straight to the target.
 */

type Focus = string | (() => Element | null)

/** Milliseconds: up to the stage, a look at the move, down to the target. */
const UP = 320
const LOOK = 380
const DOWN = 460

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

/** Resolves on the first sign that the visitor wants to get on with it. */
function impatience() {
  const state = { now: false, stop: () => {}, felt: Promise.resolve() }
  const options = { passive: true, capture: true } as const
  state.felt = new Promise<void>((resolve) => {
    const skip = () => {
      state.now = true
      state.stop()
      resolve()
    }
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
    for (const event of events) window.addEventListener(event, skip, options)
    state.stop = () => {
      for (const event of events) window.removeEventListener(event, skip, options)
    }
  })
  return state
}
type Impatience = ReturnType<typeof impatience>

/** Scroll there with an easing of our own: the browser's takes as long as it likes. */
async function glideTo(top: number | (() => number), duration: number, visitor: Impatience) {
  const goal = () => (typeof top === 'number' ? top : top())
  const from = window.scrollY
  const start = performance.now()
  for (let t = 0; t < 1 && !visitor.now; ) {
    await frame()
    t = Math.min(1, (performance.now() - start) / duration)
    const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
    // Asked again each frame: pictures loading above it may move the target.
    window.scrollTo({ top: from + (goal() - from) * eased, behavior: 'instant' })
  }
  if (visitor.now) window.scrollTo({ top: goal(), behavior: 'instant' })
}

async function findFocus(focus: Focus, within = 2500) {
  const get = typeof focus === 'string' ? () => document.getElementById(focus) : focus
  const start = performance.now()
  while (performance.now() - start < within) {
    const el = get()
    if (el) return el
    await frame()
  }
  return null
}

/** Where to scroll so `el` sits just under the top bar (--bar-h, in rem). */
export function topFor(el: Element) {
  const root = getComputedStyle(document.documentElement)
  const bar = parseFloat(root.getPropertyValue('--bar-h')) * parseFloat(root.fontSize) || 52
  return el.getBoundingClientRect().top + window.scrollY - bar - 16
}

/**
 * Pages left by a sequence, and how far down they were. The browser notes the
 * scroll position when the address changes, by which time we are at the top.
 */
const left: { href: string; top: number }[] = []

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    const index = left.findLastIndex((page) => page.href === window.location.href)
    if (index < 0) return
    const { top } = left[index]
    left.length = index
    void (async () => {
      const visitor = impatience()
      const start = performance.now()
      // The page has to be back, and tall enough, before it can be scrolled;
      // the browser's own attempt may come in between, so insist for a moment.
      let held = 0
      while (held < 6 && !visitor.now && performance.now() - start < 2500) {
        await frame()
        if (document.documentElement.scrollHeight - window.innerHeight < top) continue
        held = Math.abs(window.scrollY - top) < 2 ? held + 1 : 0
        window.scrollTo({ top, behavior: 'instant' })
      }
      visitor.stop()
    })()
  })
}

let inFlight = false

export function useStageNavigation() {
  const router = useRouter()

  return useCallback(
    async (href: string, focus?: Focus) => {
      if (inFlight) return
      inFlight = true
      left.push({ href: window.location.href, top: window.scrollY })

      const visitor = impatience()
      visitor.now = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      try {
        if (!visitor.now) await glideTo(0, UP, visitor)
        router.push(href, { scroll: false })
        const looked = new Promise<void>((r) => setTimeout(r, LOOK))
        const el = focus ? await findFocus(focus) : null
        if (!el) {
          window.scrollTo({ top: 0, behavior: 'instant' })
          return
        }
        if (!visitor.now) await Promise.race([looked, visitor.felt])
        await glideTo(() => topFor(el), DOWN, visitor)
      } finally {
        visitor.stop()
        inFlight = false
      }
    },
    [router]
  )
}
