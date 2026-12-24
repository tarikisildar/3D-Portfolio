import { useSyncExternalStore } from 'react'
import { rigState } from '../rigState'

/**
 * The first moments of a visit: the drawn plan, and the room rising out of it.
 *
 * `drawing`: the plan is on the sheet and the room is on its way.
 * `rising`: the room is there and is taking the drawing's place.
 * `done`: the room is all there is, usually for the rest of the visit.
 * `plan`: there is no room to show, so the drawing stays, with a note why.
 */
export type Phase = 'drawing' | 'rising' | 'done' | 'plan'
type State = { phase: Phase; note: string }

/** Seconds from the first frame of the room to the last movement. */
export const RISE = 1.6
/** How much faster it goes once somebody shows they want to get on. */
const HURRY = 7

let state: State = { phase: 'drawing', note: '' }
const listeners = new Set<() => void>()
const set = (next: State) => {
  state = next
  for (const listener of listeners) listener()
}

const sheet = () => document.querySelector<HTMLElement>('[data-sheet]')
const EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
let rate = 1
const hurry = () => {
  rate = HURRY
}
function listen(on: boolean) {
  for (const event of EVENTS) {
    if (on) window.addEventListener(event, hurry, { passive: true, capture: true })
    else window.removeEventListener(event, hurry, { capture: true })
  }
}

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export const arrival = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },

  /** Whether a drawn plan is waiting for this room to take its place. */
  hasPlan: () => state.phase === 'drawing' && Boolean(document.querySelector('[data-plan]:not([hidden]) svg')),

  /** The room can be drawn. The pen gets a moment to finish its last lines. */
  async ready() {
    const early = window.__early
    if (!early) return
    early.hurry()
    const start = performance.now()
    while (early.pen() < 1 && performance.now() - start < 400) {
      await new Promise((r) => requestAnimationFrame(r))
    }
  },

  /** From here on the room is under the drawing; step() takes it from there. */
  begin(still: boolean) {
    window.__early?.stop()
    sheet()?.setAttribute('data-rising', still ? 'still' : '')
    rigState.rise = still ? { t: RISE, height: 1, wash: 1 } : { t: 0, height: 0, wash: 0 }
    rate = window.scrollY > rigState.stage ? HURRY : 1
    listen(true)
    set({ phase: 'rising', note: '' })
    // The plain cross-fade is the style sheet's.
    if (still) window.setTimeout(arrival.end, 320)
  },

  /** Advance by dt seconds. True while there is more to come. */
  step(dt: number) {
    const { rise } = rigState
    if (state.phase !== 'rising' || rise.t >= RISE) return false
    rise.t = Math.min(RISE, rise.t + dt * rate)
    const up = Math.min(1, rise.t / 0.75)
    // Quick off the paper, then settling at its height.
    rise.height = 1 - (1 - up) ** 3
    rise.wash = Math.min(1, Math.max(0, (rise.t - 0.3) / 1.1))
    sheet()?.style.setProperty('--fade', String(1 - smooth(0.2, 0.85, rise.t)))
    if (rise.t >= RISE) arrival.end()
    return true
  },

  /** The room has the stage to itself. */
  end() {
    if (state.phase === 'done') return
    window.__early?.stop()
    listen(false)
    rigState.rise = { t: RISE, height: 1, wash: 1 }
    set({ phase: 'done', note: '' })
    const root = sheet()
    root?.removeAttribute('data-rising')
    root?.removeAttribute('data-drawing')
    // As it should be if it is ever wanted again.
    root?.style.removeProperty('--fade')
    root?.style.setProperty('--drawn', '1')
  },

  /** No room, or not yet: finish the drawing and say why it is still one. */
  keepPlan(note: string) {
    if (state.phase === 'rising') arrival.end()
    window.__early?.hurry()
    sheet()?.setAttribute('data-drawing', '')
    set({ phase: 'plan', note })
  },

  /** What stood in the way of the room is gone. */
  givePlanUp() {
    if (state.phase === 'plan') arrival.end()
  },
}

const first: State = state
export function useArrival() {
  return useSyncExternalStore(arrival.subscribe, arrival.get, () => first)
}
