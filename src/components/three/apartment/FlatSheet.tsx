'use client'

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { Chapter, FloorPlan, Rect } from '@/data/chapters'
import { useChapter } from '../ChapterContext'
import { useArrival } from '../arrival/arrival'
import { reducedMotion } from '../motion'
import { rigState } from '../rigState'
import { onStageHeight } from '../stageStatus'
import { switchLamp } from './ApartmentRoom'
import { phaseName, type TimePreset } from './daylight'
import { Cassettes, PlayerBar, usePicked, usePlayer } from './Cassettes'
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
import { DESK, tour, useTour } from './tour'
import { walker } from '../walk/walker'
import { linkToView } from './viewLink'
import { visit } from './visit'
import { useWeather, type WeatherKind } from './weather'
import styles from './FlatSheet.module.css'
import rack from './Cassettes.module.css'

/**
 * The flat's own sheet: a floor plan that is also its light switches.
 *
 * Everything the room offers a pointer is here as an ordinary control as well:
 * the lamps, the time of day, the music, and places to stand that no page
 * leads to. The red cone on the plan is the camera, live.
 */

/**
 * How it is laid out, by how much stage there is: a column with everything
 * under each other, two columns where the stage is low, and on phones and in
 * very low windows a drawer along the foot that leaves the room in view.
 */
type Layout = 'column' | 'wide' | 'dock'
/** The column is 440 pixels tall; the rest is the bar, the title block and air. */
const COLUMN_HEIGHT = 592
const WIDE_HEIGHT = 306
/** How much more either needs with a rack of tapes, to end above the title block. */
const RACK = { column: 200, wide: 176 }
const DESK_WIDTH = 1024
/** Pixels a plan may take, so that a square room leaves space for its switches. */
const PLAN_HEIGHT = 168

const layoutNow = (rack: boolean): Layout => {
  if (window.innerWidth < DESK_WIDTH || rigState.stage < WIDE_HEIGHT + (rack ? RACK.wide : 0)) return 'dock'
  return rigState.stage < COLUMN_HEIGHT + (rack ? RACK.column : 0) ? 'wide' : 'column'
}
const useLayout = (rack: boolean) =>
  useSyncExternalStore<Layout>(
    (listener) => {
      const stop = onStageHeight(listener)
      window.addEventListener('resize', listener)
      return () => {
        stop()
        window.removeEventListener('resize', listener)
      }
    },
    () => layoutNow(rack),
    () => 'column'
  )

/** The last pick the sheet has opened for. One can be made during a video, while there is no sheet. */
let lastSeen = 0

export function FlatSheet() {
  const { chapter, pending } = useChapter()
  const { lamps } = useLightStore()
  const { inside, stop } = useTour()
  const tapes = chapter.baked?.tapes
  const layout = useLayout(Boolean(tapes))
  // Opened on one kind of stage it stays folded on the others, where it may
  // take up more than it is worth.
  const [opened, setOpened] = useState<Partial<Record<Layout, boolean>>>(() => ({
    column: visit.get('sheet-column') === 'open',
    wide: visit.get('sheet-wide') === 'open',
  }))
  const [tab, setTab] = useState<Tab>('lamps')
  // Spotify's player has to be in sight while there is one, so it stays when
  // the sheet is folded, and a tape picked in the room opens the sheet at it.
  const player = usePlayer()
  const picked = usePicked()
  const [seen, setSeen] = useState(lastSeen)
  useEffect(() => {
    lastSeen = picked
  }, [picked])
  if (picked !== seen) {
    setSeen(picked)
    // At the desk the tapes themselves are in view, and the sheet would lie over
    // them; the player alone will do. On a phone that has a bar of its own, and
    // only somebody who has yet to be told about Spotify needs the drawer.
    if (layout === 'dock' ? !player : stop !== DESK) setOpened((was) => ({ ...was, [layout]: true }))
    setTab('tapes')
  }
  const plan = chapter.baked?.plan
  const { phase } = useArrival()
  const ready = Boolean(chapter.baked && !pending && lamps.length && phase === 'done')
  const open = ready && Boolean(opened[layout])
  const docked = layout === 'dock'

  const panel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLButtonElement>(null)

  // The overview is framed around the sheet, so tell it how much is covered.
  useEffect(() => {
    const element = panel.current
    if (!element || (!open && !docked)) {
      tour.setSheet({ left: 0, bottom: 0 })
      return
    }
    const measure = () =>
      tour.setSheet(
        docked
          ? // Rather a corner of the flat behind the drawer than all of it tiny.
            { left: 0, bottom: Math.min(element.offsetHeight + 8, rigState.stage * 0.45) }
          : { left: element.offsetLeft + element.offsetWidth + 16, bottom: 0 }
      )
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
      tour.setSheet({ left: 0, bottom: 0 })
    }
  }, [open, docked, player])

  // Along the foot there is room for the view or for the drawer, not both.
  const wasInside = useRef(inside)
  useEffect(() => {
    if (inside && !wasInside.current) setOpened((was) => (was.dock ? { ...was, dock: false } : was))
    wasInside.current = inside
  }, [inside])
  // Nor for walking and the drawer.
  useEffect(() => walker.onStart(() => setOpened((was) => (was.dock ? { ...was, dock: false } : was))), [])

  if (!ready) return null

  const fold = (away: boolean) => {
    setOpened((was) => ({ ...was, [layout]: !away }))
    if (!docked) visit.set(`sheet-${layout}`, away ? 'folded' : 'open')
    // Keep the keyboard where the control was.
    requestAnimationFrame(() =>
      (away ? opener.current : panel.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
    )
  }

  const label = `${chapter.city} flat: light and viewpoints`
  const onKeyDown = (e: React.KeyboardEvent) => {
    // The first Escape steps back out of the flat, the next folds the sheet.
    if (open && e.key === 'Escape' && !tour.get().inside) fold(true)
  }

  // One section for every form of it: a player that is moved in the page starts
  // over, so it must keep its place while the rest around it comes and goes.
  // Along the foot of a phone there is no place for one: there it has the bar.
  const sheet = open && !docked
  return (
    <>
      {!open && <Strip ref={opener} onOpen={() => fold(false)} />}
      {(open || (tapes && player && !docked)) && (
        <section
          key="sheet"
          ref={panel}
          className={sheet ? styles.sheet : open ? styles.drawer : rack.mini}
          data-layout={sheet ? layout : undefined}
          data-inside={inside || undefined}
          aria-label={open ? label : 'Music in the flat'}
          onKeyDown={onKeyDown}
        >
          {sheet && (
            <>
              <Clock onClose={() => fold(true)} city={chapter.city} />
              {plan && <Plan plan={plan} chapter={chapter} />}
              <Switches chapter={chapter} />
            </>
          )}
          {open && docked && <Drawer chapter={chapter} tab={tapes || tab !== 'tapes' ? tab : 'lamps'} setTab={setTab} onClose={() => fold(true)} />}
          {tapes && (!docked || tab === 'tapes') && (
            <Cassettes key="tapes" tapes={tapes} rack={open} apart={docked} onAlbum={docked ? () => fold(true) : undefined} />
          )}
          {sheet && <Foot />}
        </section>
      )}
      {tapes && docked && <PlayerBar />}
      {!open && docked && inside && <Places />}
    </>
  )
}

/** Folded: what it is, the time in the flat, and how many lamps are on. */
function Strip({ ref, onOpen }: { ref: React.Ref<HTMLButtonElement>; onOpen: () => void }) {
  const state = useLightStore()
  const minutes = Math.round(minutesIn(state)) % 1440
  const lit = state.lamps.filter((lamp) => isLampOn(state, lamp.id)).length
  const phase = phaseName(elevationAt(state, minutes), minutes)
  const lamps = lit === 0 ? 'No lamps on' : `${lit} ${lit === 1 ? 'lamp' : 'lamps'} on`
  return (
    <button
      ref={ref}
      type="button"
      className={styles.strip}
      data-dock
      aria-expanded={false}
      aria-label={`Light and floor plan. ${formatMinutes(minutes)}, ${phase}. ${lamps}.`}
      onClick={onOpen}
    >
      <span className={styles.stripName}>
        <PlanIcon />
        <span>Plan &amp; light</span>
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

const CloseIcon = () => (
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden stroke="currentColor" strokeWidth="1.5">
    <path d="M2 2l8 8M10 2l-8 8" />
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
  const minutes = Math.round(minutesIn(state)) % 1440
  const phase = phaseName(elevationAt(state, minutes), minutes)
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
          <CloseIcon />
        </button>
      </div>
      <DaySlider />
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

/** The day as a ruler, and a button that runs along it. */
function DaySlider() {
  const state = useLightStore()
  const minutes = Math.round(minutesIn(state)) % 1440
  const phase = phaseName(elevationAt(state, minutes), minutes)
  const { rise, set } = sunTimes(state.now)
  const percent = (date: Date) => `${(berlinClock(date).minutes / 1440) * 100}%`
  const release = () => {
    const { chosen, scrubbing, playing } = lightStore.get()
    if (scrubbing && !playing) lightStore.choose(chosen)
  }
  return (
    <div className={styles.day}>
      <button
        type="button"
        className={styles.play}
        title={state.playing ? 'Stop here' : 'Play the day'}
        aria-label={state.playing ? 'Stop the day here' : 'Play the day'}
        onClick={() => (state.playing ? lightStore.stopDay() : lightStore.playDay())}
      >
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden fill="currentColor">
          <path d={state.playing ? 'M2 2h8v8H2z' : 'M2.5 1l8 5-8 5z'} />
        </svg>
      </button>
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
        onPointerDown={() => lightStore.stopDay()}
        onChange={(e) => lightStore.choose(Number(e.target.value), true)}
        onPointerUp={release}
        onKeyUp={release}
        onBlur={release}
      />
    </div>
  )
}

// --------------------------------------------------------------------- plan

const area = ([x0, z0, x1, z1]: Rect) => ({ x: x0, y: z0, width: x1 - x0, height: z1 - z0 })

function Plan({ plan, chapter }: { plan: FloorPlan; chapter: Chapter }) {
  const state = useLightStore()
  const { stops, stop, inside } = useTour()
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
      <div className={styles.plan} style={{ aspectRatio: `${width} / ${height}`, maxWidth: `${(PLAN_HEIGHT * width) / height}px` }}>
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
        {hint ?? (inside ? 'Click the floor to walk, drag to look' : stops.length ? 'Pick a spot to stand, or a lamp' : 'Pick a lamp')}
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
      {chapter.baked?.boombox && !chapter.baked.tapes && (
        <li>
          <Switch label="Boombox" on={playing} onClick={() => music.toggle(0)} />
        </li>
      )}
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

const WEATHER: Record<WeatherKind, string> = {
  clear: 'Clear',
  cloud: 'Cloudy',
  rain: 'Rain',
  snow: 'Snow',
  fog: 'Fog',
}

/** The weather, for places it is known for. */
function useOutside() {
  const { chapter } = useChapter()
  const outside = useWeather()
  return chapter.baked?.weather ? outside : null
}

/** Signed off like the sheet itself: the weather outside, and a way to pass the view on. */
function Foot() {
  const outside = useOutside()
  return (
    <div className={styles.foot}>
      {outside && (
        <dl>
          <dt>
            Weather,{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
          </dt>
          <dd className="u-figures">
            {WEATHER[outside.kind]}, {outside.temperature}&nbsp;°C
          </dd>
        </dl>
      )}
      <CopyLink />
    </div>
  )
}

function CopyLink() {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2200)
    return () => window.clearTimeout(timer)
  }, [copied])
  const copy = async () => {
    const link = linkToView()
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      // Not allowed, or not a secure page: let them copy it by hand.
      window.prompt('Link to this view', link)
    }
  }
  return (
    <button type="button" className={styles.copy} onClick={copy}>
      <span aria-live="polite">{copied ? 'Link copied' : 'Copy link to this view'}</span>
    </button>
  )
}

// ------------------------------------------------------- along the foot of a phone

const TABS = [
  { id: 'lamps', label: 'Lamps' },
  { id: 'time', label: 'Time' },
  { id: 'places', label: 'Places' },
  { id: 'tapes', label: 'Tapes' },
] as const
type Tab = (typeof TABS)[number]['id']

/** The same things one at a time, in a drawer low enough to see what they do. */
function Drawer({ chapter, tab, setTab, onClose }: {
  chapter: Chapter
  tab: Tab
  setTab: (tab: Tab) => void
  onClose: () => void
}) {
  const { stops } = useTour()
  const has = { lamps: true, time: true, places: stops.length > 0, tapes: Boolean(chapter.baked?.tapes) }
  const tabs = TABS.filter(({ id }) => has[id])
  const outside = useOutside()
  const state = useLightStore()
  return (
    <>
      <div className={styles.tabs} data-crowded={tabs.length > 3 || undefined}>
        <div role="group" aria-label="Show">
          {tabs.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <p className="u-figures">
          {formatMinutes(Math.round(minutesIn(state)) % 1440)}
          {outside && <span>{`${WEATHER[outside.kind]}, ${outside.temperature} °C`}</span>}
        </p>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Fold the sheet away" aria-expanded>
          <CloseIcon />
        </button>
      </div>
      {tab === 'lamps' && <Switches chapter={chapter} />}
      {tab === 'time' && (
        <div className={styles.timeRow}>
          <DaySlider />
          <button type="button" aria-pressed={state.chosen === null} onClick={() => lightStore.choose(null)}>
            Now
          </button>
        </div>
      )}
      {tab === 'places' && <PlaceNames share />}
    </>
  )
}

/** At a viewpoint: the others, and the way back out. */
function Places() {
  const { chapter } = useChapter()
  return (
    <div className={styles.places} data-dock data-brew-hides>
      <button type="button" className={styles.out} onClick={() => tour.leave()} aria-label={`Back out of the ${chapter.label} flat`}>
        <span aria-hidden>&larr;</span> Out
      </button>
      <PlaceNames />
    </div>
  )
}

function PlaceNames({ share = false }: { share?: boolean }) {
  const { stops, stop } = useTour()
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!chosen || !row.current) return
    row.current.scrollTo({
      left: chosen.offsetLeft - (row.current.clientWidth - chosen.offsetWidth) / 2,
      behavior: reducedMotion() ? 'instant' : 'smooth',
    })
  }, [stop])
  return (
    <div ref={row} className={styles.names} role="group" aria-label="Look around from">
      {stops.map(({ id, label }) => (
        <button key={id} type="button" aria-pressed={stop === id} onClick={() => tour.go(id)}>
          {label}
        </button>
      ))}
      {share && <CopyLink />}
    </div>
  )
}
