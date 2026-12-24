'use client'

import { useEffect, useRef, useState } from 'react'
import { tour, useTour } from '../apartment/tour'
import { brew, useBrew } from './brewStore'
import styles from './BrewOffer.module.css'

/** Where on the floor plan the coffee things are within reach, and how far that is. */
const CORNER = { x: 2.3, z: -2.2, reach: 1.1 }

/** At the coffee corner: an invitation to make one, and then the making of it. */
export function BrewOffer() {
  const { inside, stop } = useTour()
  const { on, game, failed } = useBrew()
  const [near, setNear] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(
    () =>
      tour.watch(({ x, z, overhead }) =>
        setNear(!overhead && Math.hypot(x - CORNER.x, z - CORNER.z) < CORNER.reach)
      ),
    []
  )

  // Back from the game: whoever plays with the keyboard is where they set out.
  const played = useRef(false)
  const playing = on && Boolean(game)
  useEffect(() => {
    if (playing) played.current = true
    else if (played.current) {
      played.current = false
      if (document.activeElement === document.body) button.current?.focus({ preventScroll: true })
    }
  }, [playing])

  if (playing && game) return <game.Hud />
  if (!inside || !(stop === 'coffee' || (stop === null && near))) return null
  return (
    <div className={styles.place}>
      <button ref={button} type="button" className={styles.offer} aria-busy={on} data-brew-offer onClick={() => void brew.start()}>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M3 3.5h12.5L10.8 11H7.7zM15 4.5h2.5M4 11h10.5M6 13.5v3h6.5v-3" />
        </svg>
        <span aria-live="polite">{on ? 'Setting out the things' : failed ? 'Did not load. Try again' : 'Brew a coffee'}</span>
      </button>
    </div>
  )
}
