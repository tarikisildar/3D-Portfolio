'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { chapterInAddress, useChapter } from './ChapterContext'
import type { LoadedRoom } from './roomLoader'

interface ModelContextType {
  roomModel: LoadedRoom | null
  /** Set if the room could not be loaded after all retries. */
  error: string | null
}

const ModelContext = createContext<ModelContextType>({
  roomModel: null,
  error: null,
})

export const useSharedModel = () => useContext(ModelContext)

const MAX_RETRIES = 3

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** three.js and the loaders are in here, so it is fetched on its own. */
const roomLoader = () => import('./roomLoader')
// Asked for as soon as this file runs, not once React has got to the effect.
if (typeof window !== 'undefined') void roomLoader().catch(() => {})

/**
 * Loads the active chapter's room, and swaps it when the chapter changes.
 *
 * The old room is dropped from state and disposed *before* the next one is
 * fetched, so two rooms are never resident at once. That matters on mobile,
 * where holding two furnished rooms in GPU memory is the difference between
 * working and a lost context — and it is why the map transition is worth
 * having as a curtain: it covers exactly this gap.
 */
export function ModelProvider({ children }: { children: ReactNode }) {
  const { chapter } = useChapter()
  const { id, model, baked, label } = chapter

  const [room, setRoom] = useState<LoadedRoom | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let loaded: LoadedRoom | null = null

    // Unload the outgoing room first.
    setRoom(null)
    setError(null)

    // A chapter whose room has not been built yet. Nothing to fetch, and not an
    // error — the stage shows its empty plot instead. Nor is there on the way
    // to a deep-linked chapter, which takes over in this same round of effects.
    if (!model || (!entered && chapterInAddress() !== id)) return
    entered = true

    void (async () => {
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
          const loader = await roomLoader()
          const next = await loader.loadRoom(model, baked)
          // The chapter changed (or we unmounted) while this was in flight.
          if (cancelled) {
            loader.disposeRoom(next)
            return
          }
          loaded = next
          setRoom(next)
          return
        } catch (err) {
          if (cancelled) return

          if (attempt === MAX_RETRIES) {
            console.error(`Failed to load room "${model}" after ${MAX_RETRIES} retries`, err)
            setError(`Could not load ${label}.`)
            return
          }
          await delay(1000 * (attempt + 1))
        }
      }
    })()

    return () => {
      cancelled = true
      const old = loaded
      if (old) void roomLoader().then((loader) => loader.disposeRoom(old))
    }
  }, [id, model, baked, label])

  // For one render after a change of chapter the state still holds the room
  // being left. Nobody may see it next to the new chapter's data.
  const current = room && room.model === model ? room : null
  const value = useMemo(() => ({ roomModel: current, error }), [current, error])

  return <ModelContext.Provider value={value}>{children}</ModelContext.Provider>
}

/** Whether the first chapter of this visit has started to load. */
let entered = false
