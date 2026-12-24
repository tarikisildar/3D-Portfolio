'use client'

import { useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { useProcrastinate } from './ProcrastinateContext'
import { useChapter } from './ChapterContext'
import { DEFAULT_CHAPTER_ID } from '@/data/chapters'
import type { Hotspot } from './hotspots'
import { rigState } from './rigState'

/**
 * Markers on the objects in the room you can actually use.
 *
 * This is the piece that makes the room an interface rather than a picture of
 * one. The bottom rail says the sections exist; these say *the monitors are
 * the projects* and *that paperwork is the CV*, which is the thing people were
 * not getting.
 *
 * Deliberately not a neon game HUD: a small ring in the room's own ink with a
 * plaster tag above it. The tag is always shown, because an unlabelled dot is
 * exactly the kind of mystery control people were bouncing off.
 *
 * A marker whose tag would be cut off by the edge of the stage is hidden
 * rather than shown half-clipped. The narrow phone framing pushes some objects
 * off-frame entirely; the bottom rail still reaches those sections.
 */

/** The top bar covers this much of the stage (--bar-h). */
const BAR_HEIGHT = 52

const projected = new THREE.Vector3()

/** From the middle of the ring to the tag: half the ring and the stem in globals.css. */
const STEM = 17.5
/** Where a tag may go, in order of preference. */
const PLACES = [
  { lift: 0, below: false },
  { lift: 24, below: false },
  { lift: 0, below: true },
  { lift: 48, below: false },
]

/** Square pixels of overlap from which a tag is better left out. */
const CROWDED = 60

type Area = { x0: number; y0: number; x1: number; y1: number }
/** Square pixels two areas have in common, counting a little space around them. */
const shared = (a: Area, b: Area) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 6) *
  Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 4)

type HotspotsProps = {
  hotspots: Hotspot[]
  /** Section currently being viewed; its own marker is redundant. */
  currentSection: string
}

export function HotspotMarkers({ hotspots, currentSection }: HotspotsProps) {
  const router = useRouter()
  const { start } = useProcrastinate()
  const { chapter } = useChapter()
  const buttons = useRef(new Map<string, HTMLButtonElement>())

  // Runs on every rendered frame, which with frameloop="demand" means exactly
  // when the camera moves or the canvas resizes, the only times this changes.
  useFrame(({ camera, size, gl }) => {
    const stage = Math.min(size.height, rigState.stage || size.height)
    const { left, top } = gl.domElement.getBoundingClientRect()
    // The sheet's own cells are in the way as much as another tag is.
    const taken: Area[] = [...document.querySelectorAll('.sheet__block, .sheet__north, [data-dock]')].map((el) => {
      const r = el.getBoundingClientRect()
      return { x0: r.left - left, y0: r.top - top, x1: r.right - left, y1: r.bottom - top }
    })
    const placed = []
    for (const hotspot of hotspots) {
      const button = buttons.current.get(keyOf(hotspot))
      if (!button) continue
      projected.copy(hotspot.position).project(camera)
      const x = ((projected.x + 1) / 2) * size.width
      const y = ((1 - projected.y) / 2) * size.height
      const tag = button.firstElementChild as HTMLElement
      placed.push({ button, x, y, half: tag.offsetWidth / 2, tall: tag.offsetHeight })
    }
    // From the front to the back: a tag that is in the way of one nearer to the
    // viewer goes up on a longer stem, where there is more room, or hangs down.
    placed.sort((a, b) => b.y - a.y)
    for (const { button, x, y, half, tall } of placed) {
      let best: { area: Area; lift: number; below: boolean; cost: number } | null = null
      for (const [rank, { lift, below }] of PLACES.entries()) {
        const near = STEM + lift
        const area = {
          x0: x - half,
          x1: x + half,
          y0: below ? y + near : y - near - tall,
          y1: below ? y + near + tall : y - near,
        }
        const fits = area.x0 >= 4 && area.x1 <= size.width - 4 && area.y0 >= BAR_HEIGHT && area.y1 <= stage - 4
        if (!fits) continue
        const cost = taken.reduce((sum, other) => sum + shared(area, other), 0) + rank
        if (!best || cost < best.cost) best = { area, lift, below, cost }
      }
      const fits = best && y >= BAR_HEIGHT && y <= stage - 4
      button.style.visibility = fits ? '' : 'hidden'
      if (!best || !fits) continue
      button.style.setProperty('--lift', `${best.lift}px`)
      button.toggleAttribute('data-below', best.below)
      // Nowhere to go without lying on another: the ring alone will do.
      const crowded = best.cost > CROWDED
      button.toggleAttribute('data-bare', crowded)
      if (!crowded) taken.push(best.area)
      taken.push({ x0: x - 7, x1: x + 7, y0: y - 7, y1: y + 7 })
    }
  })

  // On a phone the button for this is right below, and there is no room twice.
  const narrow = useThree((state) => state.size.width < 640)
  if (hotspots.length === 0) return null

  return (
    <>
      {hotspots.map((hotspot) => {
        if (
          hotspot.target.kind === 'section' &&
          hotspot.target.section === currentSection
        ) {
          return null
        }
        if (narrow && hotspot.target.kind === 'procrastinate') return null

        const key = keyOf(hotspot)

        const activate = () => {
          if (hotspot.target.kind === 'procrastinate') {
            start('hotspot_click', 'room_hotspot')
            return
          }
          const href =
            chapter.id === DEFAULT_CHAPTER_ID
              ? hotspot.target.href
              : `${hotspot.target.href}?era=${chapter.id}`
          router.push(href)
        }

        return (
          <Html
            key={key}
            position={hotspot.position}
            center
            // Markers belong to the UI, not the scene: constant screen size,
            // and drawn over the room rather than scaled into it. But under
            // the stage's own chrome (title block at z 5, controls at z 10,
            // the map at z 20): on a small screen a marker sliding under the
            // title block should pass behind it, not cover it.
            zIndexRange={[4, 1]}
          >
            <button
              ref={(el) => {
                if (el) buttons.current.set(key, el)
                else buttons.current.delete(key)
              }}
              onClick={activate}
              aria-label={hotspot.label}
              className="hotspot group"
              type="button"
            >
              <span className="hotspot__label">{hotspot.label}</span>
              <span aria-hidden className="hotspot__stem" />
              <span aria-hidden className="hotspot__ring" />
            </button>
          </Html>
        )
      })}
    </>
  )
}

function keyOf(hotspot: Hotspot) {
  return hotspot.target.kind === 'procrastinate'
    ? 'procrastinate'
    : hotspot.target.section
}
