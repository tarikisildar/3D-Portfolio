import { useSyncExternalStore } from 'react'

/**
 * Being in the flat rather than over it: at one of the viewpoints on the floor
 * plan, or wherever one has walked to from there (walk/walker.ts knows where).
 * Kept out of the address, because it is a glance and not a page; viewLink.ts
 * makes an address of it on request.
 */

/** The place whose view is that of the videos, where one can stay after them. */
export const DESK = 'desk'

export type Stop = {
  id: string
  label: string
  /** On the floor plan, in metres, and the heading in degrees from up. */
  x: number
  z: number
  heading: number
}

/** Somewhere without a name, in metres and degrees on the floor plan. */
export type Place = { x: number; z: number; heading: number }

/** Room taken up by the sheet over the stage, in CSS pixels. */
export type SheetSpace = { left: number; bottom: number }

type TourState = {
  stops: Stop[]
  /** In the flat, on foot. */
  inside: boolean
  /** The viewpoint one stands at, until one walks off. */
  stop: string | null
  /** Where the camera was last put down: a viewpoint, or some place in between. */
  from: string | Place | null
  /** Counts how often it was put down, as that can be the same place twice. */
  visits: number
  /** Asked for by a link or an early click, to go to once the room is up. */
  asked: string | Place | null
  sheet: SheetSpace
}

let state: TourState = {
  stops: [],
  inside: false,
  stop: null,
  from: null,
  visits: 0,
  asked: null,
  sheet: { left: 0, bottom: 0 },
}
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
  go: (stop: string) => set({ inside: true, stop, from: stop, visits: state.visits + 1, asked: null }),
  stand: (place: Place) => set({ inside: true, stop: null, from: place, visits: state.visits + 1, asked: null }),
  ask: (place: string | Place | null) => set({ asked: place }),
  /** On foot, away from the viewpoint. */
  walkOff() {
    if (state.stop) set({ stop: null })
  },
  leave() {
    if (state.inside || state.asked) set({ inside: false, stop: null, from: null, asked: null })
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
