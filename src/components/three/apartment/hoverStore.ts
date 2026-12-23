import { useSyncExternalStore } from 'react'

/** The label beside whatever the pointer is on. Written in the Canvas, drawn on the page. */
type Hover = { label: string; x: number; y: number; /** Beside the point instead of above it. */ beside?: boolean } | null

let hover: Hover = null
const listeners = new Set<() => void>()

export const hoverStore = {
  get: () => hover,
  set(next: Hover) {
    if (next === hover || (next && hover && next.label === hover.label && next.x === hover.x && next.y === hover.y && next.beside === hover.beside)) return
    hover = next
    for (const listener of listeners) listener()
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}
export const useHover = () => useSyncExternalStore(hoverStore.subscribe, hoverStore.get, hoverStore.get)
