'use client'

import { useMarks } from './markStore'
import styles from './FlatSheet.module.css'

/** Corners around what can be used from a viewpoint. The sheet names the same things in words. */
export function Marks() {
  return useMarks().map(({ key, x, y, width, height }) => (
    <span key={key} aria-hidden className={styles.mark} style={{ left: x, top: y, width, height }} />
  ))
}
