'use client'

import { useSyncExternalStore } from 'react'
import { DESK, useTour } from '../apartment/tour'
import { visit } from '../apartment/visit'
import { walker } from './walker'
import styles from './WalkHint.module.css'

const known = () => walker.hasWalked() || visit.get('walked') !== null
const subscribe = (listener: () => void) =>
  walker.subscribe(() => {
    if (walker.hasWalked()) visit.set('walked', 'yes')
    listener()
  })

/** Where there is something better to do in the very place the hint would cover. */
const BUSY = ['coffee', DESK, 'tapes']

const touched = () => window.matchMedia('(pointer: coarse)').matches

/** How to get about, for those who have just come in. Gone with the first step. */
export function WalkHint() {
  const { inside, stop } = useTour()
  const over = useSyncExternalStore(subscribe, known, () => true)
  const show = inside && !over && !BUSY.includes(stop ?? '')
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
              <span>
                <span className="sr-only">Press E to use what is in front of you.</span>
                <span aria-hidden className={styles.keys}>
                  <kbd>E</kbd>
                </span>
                <span aria-hidden>to use things</span>
              </span>
            </>
          )}
        </p>
      )}
    </div>
  )
}
