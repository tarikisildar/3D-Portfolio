'use client'

import { useEffect, useRef } from 'react'
import { brew, useBrew } from '../brew/brewStore'
import { useTour } from '../apartment/tour'
import { reach, useReach } from './reach'
import styles from './Prompt.module.css'

/**
 * What can be done with the thing in front of whoever is walking: a button in
 * the same place every time, which E presses as well. Making coffee takes over
 * the stage from here.
 */
export function Prompt() {
  const { focus } = useReach()
  const { on, game, failed } = useBrew()
  // The drawer along the foot of a phone lies where this would be.
  const { inside, sheet } = useTour()
  const button = useRef<HTMLButtonElement>(null)
  const coffee = focus?.key === 'to:brew'

  // Back from the game: whoever plays with the keyboard is where they set out.
  const played = useRef(false)
  const playing = on && Boolean(game)
  useEffect(() => {
    if (playing) played.current = true
    else if (played.current && coffee) {
      played.current = false
      if (document.activeElement === document.body) button.current?.focus({ preventScroll: true })
    } else if (!inside) played.current = false
  }, [playing, coffee, inside])

  if (playing && game) return <game.Hud />
  if (!on && (!focus || sheet.bottom > 0)) return null
  const label = on ? 'Setting out the things' : coffee && failed ? 'Did not load. Try again' : focus?.label
  return (
    <div className={styles.place}>
      <button
        ref={button}
        type="button"
        className={styles.offer}
        aria-busy={on}
        aria-keyshortcuts="E"
        data-brew-offer={on || coffee || undefined}
        onClick={() => (on ? undefined : failed && coffee ? void brew.start() : reach.use())}
      >
        <kbd aria-hidden>E</kbd>
        {(on || coffee) && (
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M3 3.5h12.5L10.8 11H7.7zM15 4.5h2.5M4 11h10.5M6 13.5v3h6.5v-3" />
          </svg>
        )}
        <span>{label}</span>
      </button>
    </div>
  )
}
