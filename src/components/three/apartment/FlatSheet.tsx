'use client'

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { Chapter, FloorPlan, Rect } from '@/data/chapters'
import { useChapter } from '../ChapterContext'
import { switchLamp } from './ApartmentRoom'
import { phaseName, type TimePreset } from './daylight'
import { music } from './flatObjects'
import {
  elevationAt,
  isLampOn,
  lightStore,
  minutesIn,
  presetMinutes,
  useLightStore,
  type LightState,
} from './lightStore'
import { berlinClock, formatMinutes, sunTimes } from './sun'
import { tour, useTour } from './tour'
import { visit } from './visit'
import styles from './FlatSheet.module.css'

/**
 * The flat's own sheet: a floor plan that is also its light switches.
 *
 * Everything the room offers a pointer is here as an ordinary control as well:
 * the lamps, the time of day, the music, and places to stand that no page
 * leads to. The red cone on the plan is the camera, live.
 */

const WIDE = '(min-width: 1024px)'
const useWide = () =>
  useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(WIDE)
      query.addEventListener('change', listener)
      return () => query.removeEventListener('change', listener)
    },
    () => window.matchMedia(WIDE).matches,
    () => false
  )

export function FlatSheet() {
  const { chapter, pending } = useChapter()
  const { lamps } = useLightStore()
  const wide = useWide()
  const [wanted, setWanted] = useState(() => visit.get('sheet') === 'open')
  const plan = chapter.baked?.plan
  const ready = Boolean(plan && !pending && lamps.length)
  const open = ready && wanted

  const panel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLButtonElement>(null)

  // The overview is framed around the sheet, so tell it how much is covered.
  useEffect(() => {
    const element = panel.current
    if (!open || !element) {
      tour.setSheet({ left: 0, bottom: 0 })
      return
    }
    const measure = () =>
      tour.setSheet(
        wide
          ? { left: element.offsetLeft + element.offsetWidth + 16, bottom: 0 }
          : { left: 0, bottom: element.offsetHeight + 16 }
      )
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
      tour.setSheet({ left: 0, bottom: 0 })
    }
  }, [open, wide])

  if (!ready || !plan) return null

  const fold = (away: boolean) => {
    setWanted(!away)
    visit.set('sheet', away ? 'folded' : 'open')
    // Keep the keyboard where the control was.
    requestAnimationFrame(() =>
      (away ? opener.current : panel.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
    )
  }

  if (!open) return <Strip ref={opener} onOpen={() => fold(false)} />

  return (
    <section
      ref={panel}
      className={styles.sheet}
      aria-label={`${chapter.city} flat: light and viewpoints`}
      onKeyDown={(e) => {
        // The first Escape steps back from a viewpoint, the next folds the sheet.
        if (e.key === 'Escape' && !tour.get().stop) fold(true)
      }}
    >
      <Clock onClose={() => fold(true)} city={chapter.city} />
      <div className={styles.body}>
        <Plan plan={plan} chapter={chapter} />
        <Switches chapter={chapter} />
      </div>
      <Viewpoints />
    </section>
  )
}

/** Folded: the time in the flat and how many lamps are on, no more. */
function Strip({ ref, onOpen }: { ref: React.Ref<HTMLButtonElement>; onOpen: () => void }) {
  const state = useLightStore()
  const minutes = Math.round(minutesIn(state))
  const lit = state.lamps.filter((lamp) => isLampOn(state, lamp.id)).length
  const phase = phaseName(elevationAt(state, minutes), minutes)
  const lamps = lit === 0 ? 'No lamps on' : `${lit} ${lit === 1 ? 'lamp' : 'lamps'} on`
  return (
    <button
      ref={ref}
      type="button"
      className={styles.strip}
      aria-expanded={false}
      aria-label={`Light and floor plan. ${formatMinutes(minutes)}, ${phase}. ${lamps}.`}
      onClick={onOpen}
    >
      <span className={styles.glyph}>
        <PlanIcon />
      </span>
      <span className="u-figures">{formatMinutes(minutes)}</span>
      <span className={styles.stripPhase}>{phase}</span>
      <span className={styles.stripLamps}>{lamps}</span>
    </button>
  )
}

const PlanIcon = () => (
  <svg viewBox="0 0 20 16" width="20" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M1 1h18v7h-8v7H1zM11 1v3M11 6.5V8" />
  </svg>
)

// --------------------------------------------------------------------- time

const PRESETS: { id: TimePreset | 'now'; label: string }[] = [
  { id: 'now', label: 'Now' },
  { id: 'day', label: 'Day' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' },
]

const chosenPreset = (state: LightState) =>
  state.chosen === null
    ? 'now'
    : (['day', 'dusk', 'night'] as const).find((preset) => presetMinutes(preset) === state.chosen)

function Clock({ onClose, city }: { onClose: () => void; city: string }) {
  const state = useLightStore()
  const minutes = Math.round(minutesIn(state))
  const phase = phaseName(elevationAt(state, minutes), minutes)
  const { rise, set } = sunTimes(state.now)
  const percent = (date: Date) => `${(berlinClock(date).minutes / 1440) * 100}%`
  const active = chosenPreset(state)

  return (
    <div className={styles.clock}>
      <div className={styles.now}>
        <p className={styles.time}>
          <span className="u-figures">{formatMinutes(minutes)}</span>
          <span className={styles.phase}>
            {phase}
            {state.chosen === null && <span className={styles.live}> in {city}, now</span>}
          </span>
        </p>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Fold the sheet away" aria-expanded>
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden stroke="currentColor" strokeWidth="1.5">
            <path d="M2 2l8 8M10 2l-8 8" />
          </svg>
        </button>
      </div>
      <input
        type="range"
        className={styles.slider}
        min={0}
        max={1435}
        step={5}
        value={Math.min(1435, minutes)}
        aria-label="Time of day in the flat"
        aria-valuetext={`${formatMinutes(minutes)}, ${phase}`}
        style={{ '--rise': percent(rise), '--set': percent(set) } as React.CSSProperties}
        onChange={(e) => lightStore.choose(Number(e.target.value), true)}
        onPointerUp={() => lightStore.choose(lightStore.get().chosen)}
        onKeyUp={() => lightStore.choose(lightStore.get().chosen)}
      />
      <div className={styles.presets} role="group" aria-label="Time of day">
        {PRESETS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={active === id}
            onClick={() => (id === 'now' ? lightStore.choose(null) : lightStore.choosePreset(id))}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

// --------------------------------------------------------------------- plan

const area = ([x0, z0, x1, z1]: Rect) => ({ x: x0, y: z0, width: x1 - x0, height: z1 - z0 })

function Plan({ plan, chapter }: { plan: FloorPlan; chapter: Chapter }) {
  const state = useLightStore()
  const { stops, stop } = useTour()
  const [hint, setHint] = useState<string | null>(null)
  const cone = useRef<SVGGElement>(null)
  const hatch = useId()
  const { x: left, y: top, width, height } = area(plan.extent)

  useEffect(
    () =>
      tour.watch(({ x, z, heading, overhead }) => {
        const node = cone.current
        if (!node) return
        node.setAttribute('transform', `translate(${x.toFixed(3)} ${z.toFixed(3)}) rotate(${heading.toFixed(1)})`)
        // Over the roof the camera stands outside the drawing.
        node.style.opacity = overhead ? '0' : '1'
      }),
    []
  )

  // Marks are placed in percent so they keep a comfortable size of their own.
  const at = (x: number, z: number) => ({
    left: `${((x - left) / width) * 100}%`,
    top: `${((z - top) / height) * 100}%`,
  })
  const point = (label: string) => ({
    onPointerEnter: () => setHint(label),
    onPointerLeave: () => setHint(null),
    onFocus: () => setHint(label),
    onBlur: () => setHint(null),
  })

  return (
    <div className={styles.planBox}>
      <div className={styles.plan} style={{ aspectRatio: `${width} / ${height}` }}>
        <svg viewBox={`${left} ${top} ${width} ${height}`} aria-hidden>
          <defs>
            <pattern id={hatch} width="0.34" height="0.34" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="0.34" className={styles.hatch} />
            </pattern>
          </defs>
          {plan.closed.map((rect, i) => (
            <rect key={i} {...area(rect)} fill={`url(#${hatch})`} className={styles.closed} />
          ))}
          {plan.doors.map(([hx, hz, sx, sz, ox, oz], i) => {
            const radius = Math.hypot(ox - hx, oz - hz)
            const sweep = (ox - hx) * (sz - hz) - (oz - hz) * (sx - hx) > 0 ? 0 : 1
            return (
              <path
                key={i}
                className={styles.door}
                d={`M${hx} ${hz}L${ox} ${oz}A${radius} ${radius} 0 0 ${sweep} ${sx} ${sz}`}
              />
            )
          })}
          {plan.walls.map((rect, i) => (
            <rect key={i} {...area(rect)} className={styles.wall} />
          ))}
          {plan.windows.map(([x0, z0, x1, z1], i) => (
            <line key={i} x1={x0} y1={z0} x2={x1} y2={z1} className={styles.window} />
          ))}
          <g ref={cone} className={styles.cone}>
            <path d="M0 0L-0.95 -1.9A2.12 2.12 0 0 1 0.95 -1.9Z" />
            <circle r="0.15" />
          </g>
        </svg>

        {/* The same switches as in the list, so the list is the one that is
            read out and tabbed through. */}
        {state.lamps.map((lamp) => {
          const place = plan.lamps[lamp.id]
          if (!place) return null
          const on = isLampOn(state, lamp.id)
          return (
            <button
              key={lamp.id}
              type="button"
              tabIndex={-1}
              aria-hidden
              className={styles.lamp}
              data-on={on || undefined}
              style={at(...place)}
              onClick={() => switchLamp(chapter, lamp.id)}
              onPointerEnter={() => setHint(lamp.label)}
              onPointerLeave={() => setHint(null)}
            />
          )
        })}
        {stops.map(({ id, label, x, z, heading }) => (
          <button
            key={id}
            type="button"
            className={styles.stop}
            aria-label={`Look from: ${label}`}
            aria-pressed={stop === id}
            style={{ ...at(x, z), '--heading': `${heading}deg` } as React.CSSProperties}
            onClick={() => (stop === id ? tour.leave() : tour.go(id))}
            {...point(label)}
          >
            <svg viewBox="-9 -9 18 18" width="18" height="18" aria-hidden>
              <path d="M0 -8.5L5.5 -1.5H-5.5Z" />
              <circle r="4.2" />
            </svg>
          </button>
        ))}
      </div>
      <p className={styles.hint} aria-hidden>
        {hint ?? (stop ? 'Drag the room to look around' : stops.length ? 'Pick a spot to stand, or a lamp' : 'Pick a lamp')}
      </p>
    </div>
  )
}

// ------------------------------------------------------------------- lists

function Switches({ chapter }: { chapter: Chapter }) {
  const state = useLightStore()
  const playing = useSyncExternalStore(music.subscribe, music.isOn, () => false)
  return (
    <ul className={styles.switches}>
      {state.lamps.map((lamp) => (
        <li key={lamp.id}>
          <Switch label={lamp.label} on={isLampOn(state, lamp.id)} onClick={() => switchLamp(chapter, lamp.id)} />
        </li>
      ))}
      <li>
        <Switch label="Boombox" on={playing} onClick={() => music.toggle(0)} />
      </li>
    </ul>
  )
}

function Switch({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={styles.switch} onClick={onClick}>
      <span>{label}</span>
      <span className={styles.rocker} aria-hidden />
    </button>
  )
}

/** On a phone the marks on the plan are too small to hit, so they get names. */
function Viewpoints() {
  const { stops, stop } = useTour()
  if (!stops.length) return null
  return (
    <div className={styles.viewpoints} role="group" aria-label="Look around from">
      {stops.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={stop === id}
          onClick={() => (stop === id ? tour.leave() : tour.go(id))}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
