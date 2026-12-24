'use client'

import { useHover } from './hoverStore'
import styles from './FlatSheet.module.css'

/** Where the top bar ends, and what a label needs below it. */
const HIGHEST = 52 + 36

/** Names what the pointer is on. The sheet offers the same things in words, so it stays silent for screen readers. */
export function HoverLabel() {
  const hover = useHover()
  if (!hover) return null
  return (
    <div
      aria-hidden
      className={styles.hover}
      style={{
        transform: `translate(${Math.round(hover.x)}px, ${Math.round(hover.beside ? hover.y : Math.max(hover.y, HIGHEST))}px) ${
          hover.beside ? 'translate(12px, -50%)' : 'translate(-50%, calc(-100% - 8px))'
        }`,
      }}
    >
      {hover.label}
    </div>
  )
}
