'use client'

import { ReactNode, useEffect, useRef, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import Footer from '@/components/ui/Footer'
import { TopBar } from '@/components/layout/TopBar'
import { SectionRail } from '@/components/layout/SectionRail'
import { ModelProvider } from '@/components/three/ModelContext'
import { ProcrastinateProvider } from '@/components/three/ProcrastinateContext'
import { ChapterProvider } from '@/components/three/ChapterContext'
import { StageSheet } from '@/components/three/arrival/StageSheet'
import { tour } from '@/components/three/apartment/tour'
import { reducedMotion } from '@/components/three/motion'

// The 3D scene exists only in the browser. Until it is there, the stage shows
// the floor plan (StageSheet), so there is nothing to render for "loading".
const loadScene = () => import('../three/Scene3D')
const Scene3D = dynamic(loadScene, { ssr: false })
// Asked for as soon as this file runs, not once the page has hydrated.
if (typeof window !== 'undefined') void loadScene().catch(() => {})

interface SiteWrapperProps {
  children: ReactNode
  /** For the footer's copyright line. */
  year: number
}

/** How much of the screen the room gets; see --stage-h in globals.css. */
function stageFor(pathname: string) {
  if (pathname === '/') return 'home'
  return /^\/(projects|blog)\/./.test(pathname) ? 'detail' : 'section'
}

/** Somebody walking round the room gets as much of it as on Home, on every page. */
const isInside = () => tour.get().inside
const isOutside = () => false

/**
 * The page moves over when the room is given more or less of the screen, unless
 * it is being read: then the text stays where it is.
 */
function useGivingWay(pathname: string) {
  const stage = useRef<HTMLDivElement>(null)
  const space = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLElement>(null)
  const path = useRef(pathname)
  path.current = pathname

  useEffect(() => {
    const [room, gap, text] = [stage.current, space.current, page.current]
    if (!room || !gap || !text) return
    const look = () => ({ height: gap.offsetHeight, path: path.current, window: `${window.innerWidth} ${window.innerHeight}` })
    let last = look()
    let scrolled = window.scrollY
    const onScroll = () => {
      scrolled = window.scrollY
    }
    const observer = new ResizeObserver(() => {
      const before = last
      last = look()
      const by = last.height - before.height
      // Another page or another window is laid out anew anyway.
      if (!by || last.path !== before.path || last.window !== before.window) return
      if (scrolled > before.height / 4) {
        // Some browsers have seen to it themselves, so go by where the text is.
        window.scrollBy({ top: text.getBoundingClientRect().top - (before.height - scrolled), behavior: 'instant' })
      } else if (!reducedMotion()) {
        const timing = { duration: 480, easing: 'cubic-bezier(0.3, 0, 0.1, 1)' }
        room.animate([{ height: `${before.height}px` }, { height: `${last.height}px` }], timing)
        text.animate([{ transform: `translateY(${-by}px)` }, { transform: 'none' }], timing)
      }
    })
    observer.observe(gap)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  return { stage, space, page }
}

/**
 * The room is the page, not a banner on it.
 *
 * The 3D viewport is fixed behind everything and fills the screen; the content
 * scrolls over it, starting one screen down so the room is what you land on.
 * Previously it was a 50vh strip pinned above a near-black page, which made the
 * most distinctive thing on the site look like a decorative header — and left
 * the join between warm room and dark page reading as a rendering fault.
 *
 * Chrome is two thin bars with the viewport between them: when you are in, up
 * top; where in the room you are looking, along the bottom.
 */
export default function SiteWrapper({ children, year }: SiteWrapperProps) {
  const pathname = usePathname()
  const inside = useSyncExternalStore(tour.subscribe, isInside, isOutside)
  const refs = useGivingWay(pathname)
  const stage = inside ? 'home' : stageFor(pathname)
  return (
    <ProcrastinateProvider>
      {/* ChapterProvider is outside ModelProvider because which room gets
          loaded is a function of which chapter is active. */}
      <ChapterProvider>
        <ModelProvider>
          <div data-stage={stage}>
          {/* Tab order: skip link, both bars, the room, then the page. */}
          <a href="#content" className="u-skip screen-only">
            Skip to the page
          </a>

          <TopBar />
          <SectionRail />

          {/* The viewport. Fixed, full-bleed, and behind the content.
              `screen-only` is dropped when a page is printed. */}
          <div
            ref={refs.stage}
            className="screen-only fixed inset-x-0 top-0 z-0 overflow-hidden bg-[var(--plaster)]"
            style={{ height: 'var(--stage-h)' }}
          >
            <StageSheet>
              <Scene3D />
            </StageSheet>
          </div>

          {/* Reserves the stage, so the content begins exactly where the room
              ends. The intro then sits on screen from the moment the page
              opens rather than waiting behind a scroll. */}
          <div
            ref={refs.space}
            className="screen-only pointer-events-none relative z-10"
            aria-hidden
            style={{ height: 'var(--stage-h)' }}
          />

          {/* Everything below scrolls up over the room. */}
          <main
            ref={refs.page}
            id="content"
            tabIndex={-1}
            className="relative z-10 bg-[var(--plaster)]"
            style={{ paddingBottom: 'calc(var(--rail-h) + var(--player-h, 0px) + env(safe-area-inset-bottom))' }}
          >
            {children}
            <Footer year={year} />
          </main>
          </div>
        </ModelProvider>
      </ChapterProvider>
    </ProcrastinateProvider>
  )
}
