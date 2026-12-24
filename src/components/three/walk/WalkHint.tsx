'use client'

import { useSyncExternalStore } from 'react'
import { useTour } from '../apartment/tour'
import { visit } from '../apartment/visit'
import { walker } from './walker'
import styles from './WalkHint.module.css'

const known = () => walker.hasWalked() || visit.get('walked') !== null
const subscribe = (listener: () => void) =>
  walker.subscribe(() => {
    if (walker.hasWalked()) visit.set('walked', 'yes')
    listener()
  })

const touched = () => window.matchMedia('(pointer: coarse)').matches

/** How to get about, for those who have just come in. Gone with the first step. */
export function WalkHint() {
  const { inside } = useTour()
  const over = useSyncExternalStore(subscribe, known, () => true)
  const show = inside && !over
  return (
    // Always there, or its first words would not be read out.
    <div role="status" className={styles.place}>
      {show && (
        <p className={styles.hint}>
          {touched() ? (
            <>
              <span>Tap the floor to walk</span>
              <span>Drag to look around</span>
            </>
          ) : (
            <>
              <span>
                <span className="sr-only">Walk with the arrow keys, or with W, A, S and D.</span>
                <span aria-hidden className={styles.keys}>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd>
                </span>{' '}
                <span aria-hidden>or click the floor to walk</span>
              </span>
              <span>Drag to look around</span>
            </>
          )}
        </p>
      )}
    </div>
  )
}
