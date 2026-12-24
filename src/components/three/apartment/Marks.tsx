'use client'

import { useLayoutEffect, useRef } from 'react'
import { reach, useReach } from '../walk/reach'
import styles from './FlatSheet.module.css'

/** Corners around what is near while walking. The button below them and the sheet name the same things in words. */
export function Marks() {
  const { marks, focus } = useReach()
  const nodes = useRef(new Map<string, HTMLSpanElement>())
  useLayoutEffect(() => {
    reach.paint = () => {
      for (const [key, node] of nodes.current) {
        const at = reach.frames.get(key)
        if (!at) continue
        node.style.translate = `${at.x.toFixed(1)}px ${at.y.toFixed(1)}px`
        node.style.width = `${at.width.toFixed(1)}px`
        node.style.height = `${at.height.toFixed(1)}px`
      }
    }
    return () => {
      reach.paint = null
    }
  }, [])
  useLayoutEffect(() => reach.paint?.())
  return marks.map((key) => (
    <span
      key={key}
      ref={(node) => {
        if (node) nodes.current.set(key, node)
        else nodes.current.delete(key)
      }}
      aria-hidden
      className={styles.mark}
      data-focus={key === focus?.key || undefined}
    />
  ))
}
