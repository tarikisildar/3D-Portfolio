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
import { tour } from './apartment/tour'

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
/** Where a tag may go, and what it costs to put it there rather than right above. */
const PLACES = [
  { lift: 0, below: false, cost: 0 },
  { lift: 24, below: false, cost: 8 },
  { lift: 0, below: true, cost: 12 },
  { lift: 48, below: false, cost: 16 },
  { lift: 24, below: true, cost: 20 },
]
/** How far to the side it may slide on its stem, of what is possible. */
const SLIDES = [0, -0.5, 0.5, -1, 1]
/** A stem ends at least this far from the end of its tag. */
const TAG_END = 12

/** What it costs to leave a tag out, in the same measure as an overlap. */
const BARE = 150
/** What it costs when the area for the finger covers the ring of another marker. */
const IN_REACH = 60
/** How far that area goes beyond the tag; see .hotspot::after in globals.css. */
const REACH = { x: 6, y: 8 }
/** Tags stay where they are unless another place is better by this much. */
const SETTLED = 6

type Area = { x0: number; y0: number; x1: number; y1: number }
/** Square pixels two areas have in common, counting a little space around them. */
const shared = (a: Area, b: Area) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 6) *
  Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 4)

/** One way to draw a tag; without an area it is left out. */
type Option = { key: string; area: Area | null; lift: number; below: boolean; slide: number; cost: number }

/**
 * The cheapest combination of one option each. A handful of markers, and
 * anything already dearer than the best so far is dropped, so trying them all
 * is quick. Placing them one after another is not enough: the last one is left
 * with no room although there would have been some.
 */
function arrange(markers: Option[][]): Option[] {
  let best: Option[] = []
  let least = Infinity
  const chosen: Option[] = []
  const next = (cost: number) => {
    if (cost >= least) return
    if (chosen.length === markers.length) {
      least = cost
      best = [...chosen]
      return
    }
    for (const option of markers[chosen.length]) {
      // Sorted by cost, so the rest is no better.
      if (cost + option.cost >= least) break
      const { area } = option
      let sum = cost + option.cost
      if (area) for (const other of chosen) if (other.area) sum += shared(area, other.area)
      chosen.push(option)
      next(sum)
      chosen.pop()
    }
  }
  next(0)
  return best
}

const LETS_THROUGH = { pointerEvents: 'none' } as const
const TAKES_TAPS = { pointerEvents: 'auto' } as const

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
  /** Where each tag was put last. */
  const settled = useRef(new Map<string, string>())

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
      const key = keyOf(hotspot)
      const button = buttons.current.get(key)
      if (!button) continue
      projected.copy(hotspot.position).project(camera)
      const x = ((projected.x + 1) / 2) * size.width
      const y = ((1 - projected.y) / 2) * size.height
      const tag = button.firstElementChild as HTMLElement
      placed.push({ key, button, x, y, half: tag.offsetWidth / 2, tall: tag.offsetHeight })
      // A tag must not hide the ring of another marker either.
      taken.push({ x0: x - 7, x1: x + 7, y0: y - 7, y1: y + 7 })
    }

    // A tag that is in the way slides aside, goes up on a longer stem, or
    // hangs down.
    const shown: typeof placed = []
    const options: Option[][] = []
    for (const marker of placed) {
      const { key, button, x, y, half, tall } = marker
      const last = settled.current.get(key)
      const list: Option[] = []
      for (const { lift, below, cost } of PLACES)
        for (const part of SLIDES) {
          const near = STEM + lift
          const slide = Math.round(part * Math.max(0, half - TAG_END))
          const area = {
            x0: x + slide - half,
            x1: x + slide + half,
            y0: below ? y + near : y - near - tall,
            y1: below ? y + near + tall : y - near,
          }
          if (area.x0 < 4 || area.x1 > size.width - 4 || area.y0 < BAR_HEIGHT || area.y1 > stage - 4) continue
          const name = `${lift} ${below} ${part}`
          const covers = placed.some(
            (other) =>
              other !== marker &&
              Math.abs(other.x - x - slide) < half + REACH.x &&
              other.y > Math.min(area.y0, y - 6) - REACH.y &&
              other.y < Math.max(area.y1, y + 6) + REACH.y
          )
          list.push({
            key: name,
            area,
            lift,
            below,
            slide,
            cost:
              taken.reduce((sum, other) => sum + shared(area, other), cost + Math.abs(part) * 6) +
              (covers ? IN_REACH : 0) +
              (last && last !== name ? SETTLED : 0),
          })
        }
      const fits = list.length > 0 && y >= BAR_HEIGHT && y <= stage - 4
      button.style.visibility = fits ? '' : 'hidden'
      if (!fits) continue
      // Nowhere to go without lying on another: the ring alone will do.
      list.push({ key: 'bare', area: null, lift: 0, below: false, slide: 0, cost: BARE })
      shown.push(marker)
      options.push(list.sort((a, b) => a.cost - b.cost))
    }

    arrange(options).forEach((option, i) => {
      const { key, button } = shown[i]
      settled.current.set(key, option.key)
      button.style.setProperty('--lift', `${option.lift}px`)
      button.toggleAttribute('data-below', option.below)
      button.toggleAttribute('data-bare', !option.area)
      button.style.pointerEvents = option.area ? 'auto' : 'none'
      // All of it moves, to keep the area for the finger under the tag, and the
      // stem and the ring go back to the object.
      const [, stem, ring] = button.children as unknown as HTMLElement[]
      button.style.translate = `${option.slide}px 0`
      stem.style.translate = ring.style.translate = `${-option.slide}px 0`
    })
  })

  const invalidate = useThree((state) => state.invalidate)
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
          if (hotspot.target.kind === 'place') {
            tour.go(hotspot.target.id)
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
            // Its own box stays put when the tag moves, and must not catch the
            // taps meant for a neighbour. The button takes them; see above.
            style={LETS_THROUGH}
          >
            <button
              ref={(el) => {
                if (el) {
                  buttons.current.set(key, el)
                  // It may appear after the last frame, and is put in its place by one.
                  invalidate()
                } else buttons.current.delete(key)
              }}
              onClick={activate}
              aria-label={hotspot.label}
              className="hotspot group"
              style={TAKES_TAPS}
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
  const { target } = hotspot
  return target.kind === 'section' ? target.section : target.kind === 'place' ? target.id : target.kind
}
