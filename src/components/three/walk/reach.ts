import { useSyncExternalStore } from 'react'

/**
 * What somebody walking round the flat has within reach.
 *
 * LookRound.tsx looks round and writes it from inside the Canvas; the frames, the
 * button at the foot of the stage and the E key read it. Which things there are
 * changes a few times a second and goes through React; where they are on the
 * screen changes with every frame and does not.
 */

export type Frame = { x: number; y: number; width: number; height: number }

type Within = {
  /** Things with a frame round them, by key. */
  marks: string[]
  /** The one that E would use. */
  focus: { key: string; label: string } | null
}

/** A framed thing that is no part of the room's own targets, so nothing else answers for it. */
export type Way = { key: string; label: string; use: () => void }

const NOTHING: Within = { marks: [], focus: null }
let state = NOTHING
let act: (() => void) | null = null
let ways: Way[] = []
const listeners = new Set<() => void>()

const same = (a: Within, b: Within) =>
  a.focus?.key === b.focus?.key &&
  a.focus?.label === b.focus?.label &&
  a.marks.length === b.marks.length &&
  a.marks.every((key, i) => key === b.marks[i])

export const reach = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  set(next: Within | null, use: (() => void) | null = null, others: Way[] = []) {
    act = use
    ways = others
    const now = next ?? NOTHING
    if (same(now, state)) return
    state = now
    for (const listener of listeners) listener()
  },
  /** Use whatever has the focus. */
  use: () => act?.(),
  /** The way whose frame is under a pointer, in CSS pixels of the stage. */
  at(x: number, y: number) {
    for (const way of ways) {
      const frame = reach.frames.get(way.key)
      if (!frame) continue
      const { x: left, y: top, width, height } = frame
      if (x >= left && x <= left + width && y >= top && y <= top + height) return { ...way, x: left + width / 2, top }
    }
    return null
  },
  /** Where the frames are; Marks.tsx moves them. */
  frames: new Map<string, Frame>(),
  paint: null as (() => void) | null,
}

export const useReach = () => useSyncExternalStore(reach.subscribe, reach.get, () => NOTHING)
