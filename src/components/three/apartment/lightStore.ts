import { useSyncExternalStore } from 'react'
import { darkness, type TimePreset } from './daylight'
import { atBerlinMinutes, berlinClock, sunElevation, sunTimes } from './sun'

/**
 * What the visitor has asked of the flat: which time it is in there, and which
 * lamps they have switched themselves.
 *
 * A module-level store because the two sides of it live in different React
 * roots, the Canvas and the page, and because it should outlast both: change
 * page or city and come back, and the lamps are as you left them. It is only
 * ever read by components that render in the browser (Scene3D is loaded
 * without SSR), so there is no server markup for it to disagree with.
 */

export type LampInfo = {
  id: string
  label: string
  /** Comes on by itself when it gets dark. */
  evening: boolean
}

export type LightState = {
  /** Real time, refreshed every few seconds. */
  now: Date
  /** Minutes since midnight in the flat, or null to follow the real clock. */
  chosen: number | null
  /** True while the time slider is being dragged: follow it closely. */
  scrubbing: boolean
  /** Lamps in the loaded room, in switch-panel order. */
  lamps: LampInfo[]
  /** Lamps the visitor has touched. Anything else follows the daylight. */
  touched: Readonly<Record<string, boolean>>
  /** The stage is showing night, so whatever is drawn over it should be light. */
  dark: boolean
}

let state: LightState = {
  now: new Date(),
  chosen: null,
  scrubbing: false,
  lamps: [],
  touched: {},
  dark: false,
}
const listeners = new Set<() => void>()

function set(next: Partial<LightState>) {
  state = { ...state, ...next }
  for (const listener of listeners) listener()
}

export const lightStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  setLamps: (lamps: LampInfo[]) => set({ lamps }),
  setDark(dark: boolean) {
    if (dark !== state.dark) set({ dark })
  },
  tick: () => set({ now: new Date() }),
  choose: (minutes: number | null, scrubbing = false) =>
    set({ chosen: minutes, scrubbing, now: new Date() }),
  choosePreset: (preset: TimePreset) => set({ chosen: presetMinutes(preset), scrubbing: false }),
  toggleLamp(id: string) {
    const on = !isLampOn(state, id)
    set({ touched: { ...state.touched, [id]: on } })
    return on
  },
}

export function useLightStore() {
  return useSyncExternalStore(lightStore.subscribe, lightStore.get, lightStore.get)
}

export function minutesIn(s: LightState) {
  return s.chosen ?? berlinClock(s.now).minutes
}

export function elevationAt(s: LightState, minutes: number) {
  return sunElevation(atBerlinMinutes(s.now, minutes))
}

export function isLampOn(s: LightState, id: string) {
  if (id in s.touched) return s.touched[id]
  const index = s.lamps.findIndex((lamp) => lamp.id === id)
  if (index < 0 || !s.lamps[index].evening) return false
  // People do not switch everything on at once. Spreading the thresholds makes
  // the lamps come on one after another as evening falls.
  const threshold = 0.2 + 0.36 * (index / Math.max(1, s.lamps.length - 1))
  return darkness(elevationAt(s, minutesIn(s))) > threshold
}

/** Each preset is a moment on today's clock, so the slider can show it too. */
export function presetMinutes(preset: TimePreset) {
  const { rise, set: sunset } = sunTimes(state.now)
  const noon = (berlinClock(rise).minutes + berlinClock(sunset).minutes) / 2
  if (preset === 'day') return Math.round(noon)
  if (preset === 'dusk') return Math.round(berlinClock(sunset).minutes - 5)
  return 22 * 60 + 30
}
