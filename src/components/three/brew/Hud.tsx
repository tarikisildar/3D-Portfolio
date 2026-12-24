'use client'

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { useTour } from '../apartment/tour'
import { isStageMoving } from '../stageStatus'
import { brew } from './brewStore'
import { session, type Handle } from './session'
import type { Thing } from './sim'
import { BLOOM, DOSE, HOT, TOTAL } from './sim'
import { clockOf, lineFor, NAMES, remarks, stepOf, STEPS } from './words'
import styles from './Hud.module.css'

/**
 * What lies over the worktop: frames round whatever can be taken hold of, and
 * one line under it that says what to do. The frames are ordinary buttons, so
 * all of it can be done with a keyboard and is read out by a screen reader.
 */

/** Smallest frame, so that a finger finds it. */
const LEAST = 48
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']

const touched = () => window.matchMedia('(pointer: coarse)').matches

export function Hud() {
  useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot)
  const { sim } = session
  // The plan of the flat may be open beside it.
  const { left } = useTour().sheet
  const root = useRef<HTMLElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLParagraphElement>(null)
  const figures = useRef<Record<string, HTMLElement | null>>({})
  const frames = useRef(new Map<Thing, HTMLButtonElement>())
  const again = useRef<HTMLButtonElement>(null)
  const done = sim.stage === 'done'
  const handles = session.handles()
  const primary = handles.find((h) => h.primary)?.thing

  useEffect(() => {
    session.again()
    session.sounds.begin()
    return () => {
      session.sounds.end()
      session.letGo()
    }
  }, [])

  // The sheet covers part of the stage; the camera composes for the rest.
  useLayoutEffect(() => {
    const element = sheet.current
    const stage = root.current
    if (!element || !stage) return
    const measure = () => {
      const beside = element.offsetLeft + element.offsetWidth < stage.clientWidth * 0.45
      session.setCover(beside ? 0 : stage.clientHeight - element.offsetTop, beside ? element.offsetLeft + element.offsetWidth : left)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [left])

  // Numbers and places change on every frame, which is none of React's business.
  useLayoutEffect(() => {
    const touch = touched()
    const write = (node: HTMLElement | null | undefined, text: string) => {
      if (node && node.textContent !== text) node.textContent = text
    }
    session.paint = () => {
      const { sim } = session
      write(line.current, lineFor(sim, touch))
      const { scale, water, clock } = figures.current
      write(scale, `${weighs(sim) && Math.abs(sim.shown) >= 0.05 ? sim.shown.toFixed(1) : '0.0'} g`)
      write(water, `${Math.round(sim.jug ? sim.used : sim.temperature)} °C`)
      write(clock, clockOf(sim.clock))
      for (const [thing, node] of frames.current) {
        const at = session.place(thing)
        if (!at) continue
        // On its way by itself, or the visitor is: nothing to take hold of.
        node.toggleAttribute('data-away', sim.carry > 0.04 || isStageMoving())
        const w = Math.max(LEAST, at.x1 - at.x0)
        const h = Math.max(LEAST, at.y1 - at.y0)
        node.style.transform = `translate(${((at.x0 + at.x1 - w) / 2).toFixed(1)}px, ${((at.y0 + at.y1 - h) / 2).toFixed(1)}px)`
        node.style.width = `${w.toFixed(1)}px`
        node.style.height = `${h.toFixed(1)}px`
      }
    }
    session.paint()
    return () => {
      session.paint = null
    }
  }, [])
  useLayoutEffect(() => session.paint?.())

  // Whatever is next has the focus, unless somebody is busy elsewhere.
  useEffect(() => {
    const now = document.activeElement
    if (now && now !== document.body && !root.current?.contains(now) && !now.matches('[data-brew-offer]')) return
    const next = done ? again.current : primary && frames.current.get(primary)
    next?.focus({ preventScroll: true })
  }, [primary, done])

  useEffect(() => {
    // Ahead of the walk, which listens for the same keys.
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const on = e.type === 'keydown'
      const target = e.target as HTMLElement | null
      const typing = target?.matches('input, select, textarea, [contenteditable]')
      if (e.key === 'Escape') {
        if (!on) return
        e.preventDefault()
        e.stopPropagation()
        brew.stop()
        return
      }
      if (typing) return
      const ours = !target || target === document.body || target.matches('[data-grip]')
      if (ARROWS.includes(e.key) && ours) {
        const pouring = session.handles().some((h) => h.thing === 'pour')
        if (pouring) e.preventDefault()
        e.stopPropagation()
        if (pouring || !on) session.arrow(e.key, on)
      } else if ((e.key === ' ' || e.key === 'Enter') && ours) {
        // Something else on offer, not what is next: that is an ordinary button.
        if (target?.dataset.grip && target.dataset.primary === undefined) return
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) session.press(on)
      } else if (/^[wasdqe]$/i.test(e.key) && ours) e.stopPropagation()
    }
    const drop = () => session.letGo()
    // Not on the frames: the one that was pressed may be gone by then.
    const up = (e: PointerEvent) => session.up(e.pointerId, e.type === 'pointercancel')
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('keydown', key, true)
    window.addEventListener('keyup', key, true)
    window.addEventListener('blur', drop)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('keyup', key, true)
      window.removeEventListener('blur', drop)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  const at = (e: React.PointerEvent) => {
    const box = root.current?.getBoundingClientRect()
    return [e.clientX - (box?.left ?? 0), e.clientY - (box?.top ?? 0)] as const
  }
  const grip = ({ thing, primary }: Handle) => (
    <button
      key={thing}
      ref={(node) => {
        if (node) frames.current.set(thing, node)
        else frames.current.delete(thing)
      }}
      type="button"
      className={styles.grip}
      data-grip={thing}
      data-primary={primary || undefined}
      aria-label={thing === 'kettle' ? kettleName(sim) : NAMES[thing]}
      onPointerDown={(e) => {
        if (e.button) return
        e.currentTarget.setPointerCapture(e.pointerId)
        session.down(thing, e.pointerId, ...at(e), e.pointerType !== 'mouse')
      }}
      onPointerMove={(e) => session.move(e.pointerId, ...at(e))}
      onContextMenu={(e) => e.preventDefault()}
      // A click without a pointer comes from a key or a screen reader.
      onClick={(e) => {
        if (e.detail === 0) session.nudge(thing)
      }}
    />
  )

  const step = stepOf(sim.stage)
  return (
    <section ref={root} className={styles.hud} aria-label="Brew a coffee" data-done={done || undefined}>
      <style>{ROOM}</style>
      <div className={styles.shield} onPointerMove={(e) => session.move(e.pointerId, ...at(e))} />
      {handles.map(grip)}
      <div ref={sheet} className={styles.sheet} style={left ? ({ '--beside': `${left}px` } as React.CSSProperties) : undefined}>
        <div className={styles.head}>
          <p ref={line} role="status" className={styles.line} />
          <button type="button" className={styles.leave} onClick={() => brew.stop()}>
            Leave
          </button>
        </div>
        {done ? (
          <Result again={again} />
        ) : (
          <dl className={styles.cells}>
            <div>
              <dt>{STEPS[step]}</dt>
              <dd>
                {step + 1}
                <span className={styles.of}>/{STEPS.length}</span>
              </dd>
            </div>
            <div>
              <dt>Scale</dt>
              <dd ref={(node) => void (figures.current.scale = node)} />
            </div>
            <div>
              <dt>Water</dt>
              <dd ref={(node) => void (figures.current.water = node)} />
            </div>
            <div>
              <dt title="The clock runs four times faster than a real one">
                Clock <span className={styles.of}>×4</span>
              </dt>
              <dd ref={(node) => void (figures.current.clock = node)} />
            </div>
          </dl>
        )}
        {session.chilly && (
          <button type="button" className={styles.back} onClick={() => session.reheat()}>
            It is {Math.round(sim.temperature)} °C. Switch it back on
          </button>
        )}
      </div>
    </section>
  )
}

/** Between the beans and the first water nothing is on the scale that counts. */
const weighs = (sim: typeof session.sim) => sim.stage === 'weigh' || sim.water > 0

function kettleName(sim: typeof session.sim) {
  if (sim.stage === 'fill') return 'White kettle. Hold Space to fill the gooseneck'
  return `Switch of the white kettle, ${sim.heating ? 'on. Switch it off' : 'off. Switch it on'}`
}

/** What came of it, as the title block of a drawing. */
function Result({ again }: { again: React.RefObject<HTMLButtonElement | null> }) {
  const v = session.sim.verdict()
  const cells = [
    ['Coffee', `${v.dose.toFixed(1)} g`, `${DOSE}`],
    ['Water', `${v.temperature} °C`, `${HOT}`],
    ['Bloom', `${Math.round(v.bloom)} g`, `${BLOOM}`],
    ['Poured', `${Math.round(v.total)} g`, `${TOTAL}`],
    ['Clock ×4', clockOf(v.seconds), ''],
  ]
  return (
    <>
      <p className={styles.remarks}>{remarks(v).join(' ')}</p>
      <dl className={styles.cells}>
        {cells.map(([name, value, meant]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {value}
              {meant && <span className={styles.meant}> of {meant}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <div className={styles.ends}>
        <button ref={again} type="button" className={styles.again} onClick={() => session.again()}>
          Brew again
        </button>
      </div>
    </>
  )
}

/**
 * What the rest of the stage does meanwhile: it makes room. Only there while
 * this is, so there is nothing to undo.
 */
const ROOM = `
.sheet__block, .sheet__north, [data-brew-hides], .stage-controls > :not(:first-child) { display: none !important }
.stage-controls { bottom: auto !important; top: calc(var(--bar-h) + 18px) }
@media (max-width: 1023px) {
  :root, [data-stage] { --stage-max: 82svh; --stage-h: 82svh }
}
`
