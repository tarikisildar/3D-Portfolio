'use client'

import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Canvas } from '@react-three/fiber'

// Import the RoomScene component as a normal import to avoid re-mounting
import { RoomScene } from './RoomScene'
import type { PageType } from './shots'
import { useProcrastinate } from './ProcrastinateContext'
import { MapTransition } from './MapTransition'
import { TravelSound } from './TravelSound'
import { setStageHeight } from './stageStatus'
import { useChapter } from './ChapterContext'
import { SheetHeading } from './SheetHeading'
import { Sharpness, currentPixelRatio } from './Sharpness'
import { DEFAULT_CHAPTER_ID } from '@/data/chapters'
import { VIEW_NAMES } from './DrawingSheet'
import { FlatSheet } from './apartment/FlatSheet'
import { HoverLabel } from './apartment/HoverLabel'
import { Marks } from './apartment/Marks'
import { DESK, tour, useTour } from './apartment/tour'
import { WalkHint } from './walk/WalkHint'
import { BrewOffer } from './brew/BrewOffer'
import { brew } from './brew/brewStore'
import { useSharedModel } from './ModelContext'
import { arrival } from './arrival/arrival'
import { pageTypeOf } from './pages'
import { StageFallback, hasWebGL } from './StageFallback'

export default function Scene3D() {
  const pathname = usePathname()
  // Initialize with the correct page type based on current path
  const [currentPage, setCurrentPage] = useState<PageType>(pageTypeOf(pathname))
  // True while the camera is moving or a video is playing; drives the frameloop.
  const [busy, setBusy] = useState(false)
  const previousPathRef = useRef(pathname)
  const { active: procrastinating } = useProcrastinate()
  const { chapter } = useChapter()
  const { error, roomModel } = useSharedModel()
  const { inside, sheet } = useTour()
  const [drawable] = useState(hasWebGL)
  const [failed, setFailed] = useState(false)

  // Without a room the drawn plan is what there is to see, so it stays.
  useEffect(() => {
    if (!drawable) arrival.keepPlan('Needs WebGL')
    else if (error) arrival.keepPlan('Did not load')
    else if (failed) arrival.keepPlan('Stopped working')
    else arrival.givePlanUp()
  }, [drawable, error, failed, chapter, roomModel])

  // How much of the canvas this page shows, for the camera to compose in.
  const frame = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = frame.current
    if (!element) return
    const measure = () => setStageHeight(element.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // IMPORTANT: Don't use a key on the Canvas to prevent complete re-creation
  // This ensures the camera animation works

  // Update the page based on route changes
  useEffect(() => {
    if (previousPathRef.current !== pathname) {

      // Store the new path
      previousPathRef.current = pathname

      // Get the page type for the new path
      const newPage = pageTypeOf(pathname)

      setCurrentPage(newPage)
    }
  }, [pathname])

  return (
    <div ref={frame} style={{ width: '100%', height: '100%', position: 'relative' }}>
      <div className="absolute inset-x-0 top-0" style={{ height: 'var(--stage-max)' }}>
      <StageFallback drawable={drawable} room={chapter.id} onFail={setFailed}>
      {/* CRITICAL: No key prop here - we want the Canvas to persist between route changes */}
      <Canvas
        shadows
        dpr={currentPixelRatio()}
        // The room is static the overwhelming majority of the time, so the loop
        // idles on "demand" and only runs while RoomScene reports something
        // moving. Driving this as a prop (rather than calling setFrameloop
        // imperatively from inside the Canvas) is deliberate: R3F re-applies
        // the prop on every re-render, so an imperative value would be silently
        // reverted the next time navigation re-rendered this component.
        frameloop={busy ? 'always' : 'demand'}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
          // preserveDrawingBuffer forces a framebuffer copy every single frame
          // and is only needed to read pixels back (screenshots). Off.
        }}
      >
        {/* Same value as --plaster: the viewport and the page are one surface. */}
        <color attach="background" args={['#ede4d6']} />

        {/* Lighting lives in RoomScene: the key light's shadow frustum has to be
            sized to the room it is lighting, and rooms differ by a factor of
            three in extent. */}

        {/* Pass currentPage to RoomScene - this will trigger animation */}
        <Suspense fallback={null}>
          <RoomScene page={currentPage} onBusyChange={setBusy} />
        </Suspense>
        <SheetHeading />
        <Sharpness />
      </Canvas>
      </StageFallback>
      </div>

      {drawable && !failed && !procrastinating && <FlatSheet />}
      <Marks />
      <HoverLabel />
      {drawable && !failed && !procrastinating && <WalkHint />}
      {drawable && !failed && !procrastinating && <BrewOffer />}
      {/* The era selector now lives in the top bar. What is left here belongs
          to the room itself, clustered clear of the section rail — on a 390px
          screen the old row overflowed the viewport and pushed Procrastinate
          off-screen entirely. */}
      <div
        className="stage-controls pointer-events-none absolute right-4 z-10 flex items-center gap-2"
        data-low={sheet.bottom > 0 || undefined}
        data-visiting={inside || undefined}
      >
        <TravelSound />
        <StageControls page={currentPage} ready={drawable && !failed && !error} />
      </div>

      {/* Sits above the canvas and the controls: while travelling between
          chapters it is both the transition and the loading curtain. */}
      <MapTransition />
    </div>
  )
}

const controlClass =
  'pointer-events-auto rounded-full border border-[var(--rule-soft)] px-4 py-2 ' +
  'bg-[var(--veil-strong)] text-[0.8125rem] text-[var(--ink)] backdrop-blur-md ' +
  'transition-colors hover:bg-[var(--plaster-lift)] focus:outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-[var(--live)]'
const controlType = { fontVariationSettings: '"wdth" 100, "wght" 550' }

/**
 * The in-scene buttons, as ordinary DOM overlaying the canvas.
 *
 * There is always a way back from whatever the stage is showing, in the same
 * place: "Back to work" from a video, "Back to the room" from a walk round the
 * flat, "Back home" from a section. Once you have clicked into the CV on the
 * table, the room itself offers no route back to the overview; the rail does,
 * but the rail is not where you are looking.
 *
 * These used to be built with document.createElement and ~150 lines of inline
 * style assignments, then attached to a parent located by matching an inline
 * style string. They are just buttons.
 */
function StageControls({ page, ready }: { page: PageType; ready: boolean }) {
  const { stops, inside } = useTour()
  const { active, start, exit, nextVideo } = useProcrastinate()
  const { chapter } = useChapter()
  const router = useRouter()

  // The way in and the way out take each other's place, so whoever pressed one
  // with the keyboard finds themselves on the other.
  const row = useRef<HTMLDivElement>(null)
  const byKey = useRef(false)
  useEffect(() => {
    if (!byKey.current) return
    byKey.current = false
    row.current?.querySelector<HTMLElement>('[data-walk]')?.focus({ preventScroll: true })
  }, [inside])

  // The video plays on a screen in the room, from this chapter's own playlist.
  // No room or no clips means there is nothing to procrastinate with.
  const canProcrastinate = Boolean(ready && chapter.model && chapter.videos?.length)

  if (active) {
    return (
      <div className="flex gap-2">
        <button onClick={exit} className={controlClass} style={controlType}>
          Back <span className="hidden sm:inline">to work</span>
        </button>
        {chapter.baked?.looks?.[DESK] && (
          <button
            onClick={() => {
              exit()
              tour.go(DESK)
            }}
            className={controlClass}
            style={controlType}
          >
            Stay at the desk
          </button>
        )}
        <button onClick={nextVideo} className={controlClass} style={controlType}>
          Next video
        </button>
      </div>
    )
  }

  const goHome = () =>
    router.push(chapter.id === DEFAULT_CHAPTER_ID ? '/' : `/?era=${chapter.id}`)

  // Known before the room is there, so the row is complete from the start. A
  // click that early is kept until the room has arrived.
  const first = chapter.baked?.walk ?? stops[0]?.id

  return (
    <div ref={row} className="flex gap-2">
      {inside && (
        <button
          onClick={(e) => {
            byKey.current = e.detail === 0
            tour.leave()
          }}
          className={controlClass} style={controlType} data-walk>
          <span aria-hidden className="mr-1.5">&larr;</span>
          {page === 'home' ? 'Back to the room' : `Back to ${VIEW_NAMES[page]}`}
        </button>
      )}
      {!inside && page !== 'home' && (
        <button onClick={goHome} aria-label="Back home" className={controlClass} style={controlType}>
          <span aria-hidden className="sm:mr-1.5">&larr;</span>
          {/* On a phone the arrow has to do: the row is full. */}
          <span className="hidden sm:inline">Back home</span>
        </button>
      )}
      {!inside && ready && first && (
        <button
          onClick={(e) => {
            byKey.current = e.detail === 0
            tour.ask(first)
          }}
          className={controlClass} style={controlType} data-walk>
          Walk around
        </button>
      )}
      {/* On a phone the row is full; there it waits at the coffee corner. */}
      {ready && !inside && page === 'home' && chapter.baked?.looks?.coffee && (
        <button
          onClick={() => void brew.start()}
          className={`${controlClass} hidden sm:block`}
          style={controlType}
        >
          Brew a coffee
        </button>
      )}
      {canProcrastinate && (
        <button
          onClick={() => start('button_click', 'room_scene')}
          className={controlClass}
          style={controlType}
        >
          Procrastinate
        </button>
      )}
    </div>
  )
}
