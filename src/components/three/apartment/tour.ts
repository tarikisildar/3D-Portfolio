import { useSyncExternalStore } from 'react'

/**
 * Walking round the flat: which viewpoint the visitor has picked on the floor
 * plan, if any. Kept out of the address, because it is a glance and not a page;
 * viewLink.ts makes an address of it on request.
 */

export type Stop = {
  id: string
  label: string
  /** On the floor plan, in metres, and the heading in degrees from up. */
  x: number
  z: number
  heading: number
}

/** Room taken up by the sheet over the stage, in CSS pixels. */
export type SheetSpace = { left: number; bottom: number }

type TourState = {
  stops: Stop[]
  stop: string | null
  /** Asked for by a link, to go to once the room is up. */
  asked: string | null
  sheet: SheetSpace
}

let state: TourState = { stops: [], stop: null, asked: null, sheet: { left: 0, bottom: 0 } }
const listeners = new Set<() => void>()
const set = (next: Partial<TourState>) => {
  state = { ...state, ...next }
  for (const listener of listeners) listener()
}

/** The camera on the plan: metres, degrees, and how much of the room it takes in. */
export type PlanCamera = { x: number; z: number; heading: number; overhead: boolean }
let camera: PlanCamera = { x: 0, z: 0, heading: 0, overhead: true }
const watchers = new Set<(camera: PlanCamera) => void>()

export const tour = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  setStops(stops: Stop[]) {
    if (stops.length || state.stops.length) set({ stops })
  },
  go: (stop: string) => set({ stop, asked: null }),
  ask: (stop: string | null) => set({ asked: stop }),
  leave() {
    if (state.stop || state.asked) set({ stop: null, asked: null })
  },
  setSheet(sheet: SheetSpace) {
    if (sheet.left !== state.sheet.left || sheet.bottom !== state.sheet.bottom) set({ sheet })
  },

  /**
   * Called on every drawn frame. Bypasses React: the cone on the plan follows
   * the camera by having its transform written directly.
   */
  report(next: PlanCamera) {
    if (
      Math.abs(next.x - camera.x) + Math.abs(next.z - camera.z) < 0.004 &&
      Math.abs(next.heading - camera.heading) < 0.2 &&
      next.overhead === camera.overhead
    )
      return
    camera = next
    for (const watch of watchers) watch(camera)
  },
  watch(watcher: (camera: PlanCamera) => void) {
    watchers.add(watcher)
    watcher(camera)
    return () => {
      watchers.delete(watcher)
    }
  },
}

export const useTour = () => useSyncExternalStore(tour.subscribe, tour.get, tour.get)
