import { useSyncExternalStore } from 'react'

/** What can be used from where the visitor has just arrived, framed for a moment. */
export type Mark = { key: string; x: number; y: number; width: number; height: number }

const NONE: Mark[] = []
let marks = NONE
const listeners = new Set<() => void>()

export const markStore = {
  set(next: Mark[] | null) {
    if (!next && marks === NONE) return
    marks = next ?? NONE
    for (const listener of listeners) listener()
  },
}

export const useMarks = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => marks,
    () => NONE
  )
