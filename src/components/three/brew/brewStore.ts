import { useSyncExternalStore } from 'react'
import { tour } from '../apartment/tour'
import type { Shot } from '../shots'

/**
 * Whether somebody is making coffee. This is all of the game that is part of
 * the site itself; the rest is in Game.tsx and is only fetched on request.
 *
 * It is played at the coffee corner, so it ends with whatever takes the
 * visitor away from there: another viewpoint, another page, reading on.
 */

export type Game = typeof import('./Game')

type BrewState = {
  /** Asked for; the game may still be on its way. */
  on: boolean
  game: Game | null
  failed: boolean
  /** Where the game wants the camera, in the scene; null leaves it to the tour. */
  shot: Shot | null
}

let state: BrewState = { on: false, game: null, failed: false, shot: null }
const listeners = new Set<() => void>()
const set = (next: Partial<BrewState>) => {
  state = { ...state, ...next }
  for (const listener of listeners) listener()
}
let watching: (() => void) | null = null

export const brew = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  async start() {
    if (state.on) return
    // From wherever it was within reach, it begins and ends in the same place.
    if (tour.get().stop !== 'coffee') tour.go('coffee')
    set({ on: true, failed: false })
    const { visits } = tour.get()
    watching = tour.subscribe(() => {
      const now = tour.get()
      if (!now.inside || now.visits !== visits) brew.stop()
    })
    try {
      const game = state.game ?? (await import('./Game'))
      if (state.on) set({ game })
    } catch {
      brew.stop()
      set({ failed: true })
    }
  },
  stop() {
    watching?.()
    watching = null
    if (state.on) set({ on: false, shot: null })
  },
  aim: (shot: Shot | null) => set({ shot: state.on ? shot : null }),
}

export const useBrew = () => useSyncExternalStore(brew.subscribe, brew.get, brew.get)
