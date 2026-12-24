'use client'

import { useCallback, useEffect, type MouseEvent } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { reducedMotion } from './motion'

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

/**
 * Resolves on the first sign that the visitor wants to get on with it, or wants
 * nothing more of it: `gone` is set by Back, after which it is not ours to scroll.
 */
function impatience() {
  const state = { now: false, gone: false, stop: () => {}, felt: Promise.resolve() }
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
  if (visitor.gone) return
  const goal = () => (typeof top === 'number' ? top : top())
  const from = window.scrollY
  const start = performance.now()
  for (let t = 0; t < 1 && !visitor.now; ) {
    await frame()
    if (visitor.gone) return
    t = Math.min(1, (performance.now() - start) / duration)
    const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
    // Asked again each frame: pictures loading above it may move the target.
    window.scrollTo({ top: from + (goal() - from) * eased, behavior: 'instant' })
  }
  if (visitor.now && !visitor.gone) window.scrollTo({ top: goal(), behavior: 'instant' })
}

async function findFocus(focus: Focus, visitor: Impatience, within = 2500) {
  const get = typeof focus === 'string' ? () => document.getElementById(focus) : focus
  const start = performance.now()
  while (!visitor.gone && performance.now() - start < within) {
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
 * How far down a page was when a sequence left it, kept in that page's own
 * history entry: the same address can be in there more than once. The browser
 * notes the scroll position when the address changes, by which time we are at
 * the top. Everything else in the state is Next's and stays as it is.
 */
const KEY = 'stageTop'
const remember = (top: number | undefined) =>
  window.history.replaceState({ ...window.history.state, [KEY]: top }, '')

/** The sequence under way, if any. */
let current: Impatience | null = null

/** The page a plain link was clicked for, which is to open at its top. */
let headedFor: string | null = null

async function restore(top: number) {
  const visitor = (current = impatience())
  const start = performance.now()
  // The page has to be back, and tall enough, before it can be scrolled; the
  // browser's own attempt may come in between, so insist for a moment.
  let held = 0
  while (held < 6 && !visitor.now && performance.now() - start < 2500) {
    await frame()
    if (visitor.gone) break
    if (document.documentElement.scrollHeight - window.innerHeight < top) continue
    held = Math.abs(window.scrollY - top) < 2 ? held + 1 : 0
    window.scrollTo({ top, behavior: 'instant' })
  }
  visitor.stop()
  if (current === visitor) current = null
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (event) => {
    headedFor = null
    if (current) {
      current.gone = true
      current.stop()
      current = null
    }
    const top = event.state?.[KEY]
    if (typeof top !== 'number') return
    // Used up: from here on the browser keeps the position of this page itself.
    remember(undefined)
    void restore(top)
  })
}

/**
 * For the links that are always there, to go with `scroll={false}`: they open a
 * page at its top, and the page you are on goes back to it. Next leaves the
 * scroll position alone as long as any of the new page is on screen, which
 * behind a stage of its own it nearly always is.
 */
export function useTopOfPage() {
  const pathname = usePathname()
  // Once the address has changed, so the browser has noted the old position
  // for Back.
  useEffect(() => {
    if (headedFor !== pathname) return
    headedFor = null
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname])

  return useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      // Opened somewhere else, this page stays as it is.
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      if (current) {
        current.gone = true
        current.stop()
        current = null
      }
      const target = new URL(event.currentTarget.href).pathname
      if (target !== pathname) headedFor = target
      else {
        headedFor = null
        window.scrollTo({ top: 0, behavior: reducedMotion() ? 'instant' : 'smooth' })
      }
    },
    [pathname]
  )
}

export function useStageNavigation() {
  const router = useRouter()

  return useCallback(
    async (href: string, focus?: Focus) => {
      if (current) return
      const top = window.scrollY
      const visitor = (current = impatience())
      visitor.now = reducedMotion()
      try {
        if (!visitor.now) await glideTo(0, UP, visitor)
        // Back was pressed before we got going, so there is nowhere to go.
        if (visitor.gone) return
        remember(top)
        router.push(href, { scroll: false })
        const looked = new Promise<void>((r) => setTimeout(r, LOOK))
        const el = focus ? await findFocus(focus, visitor) : null
        if (visitor.gone) return
        if (!el) {
          window.scrollTo({ top: 0, behavior: 'instant' })
          return
        }
        if (!visitor.now) await Promise.race([looked, visitor.felt])
        if (el.isConnected) await glideTo(() => (el.isConnected ? topFor(el) : window.scrollY), DOWN, visitor)
      } finally {
        visitor.stop()
        if (current === visitor) current = null
      }
    },
    [router]
  )
}
