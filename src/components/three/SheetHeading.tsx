'use client'

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { arrival } from './arrival/arrival'

const forward = new THREE.Vector3()

/**
 * Lives inside the Canvas and publishes the camera's compass heading as a CSS
 * variable, which the north point outside the Canvas rotates by.
 *
 * World -Z is taken as north. Writes only when the heading actually changes,
 * and only runs on rendered frames, so an idle room costs nothing.
 */
export function SheetHeading() {
  const last = useRef<number | null>(null)

  useFrame(({ camera }) => {
    // Before there is a room the camera stands nowhere in particular; the
    // script in the page has set the needle for the view that is coming.
    if (arrival.get().phase === 'drawing' || arrival.get().phase === 'plan') return
    camera.getWorldDirection(forward)
    // Looking straight down there is no meaningful horizontal heading; keep
    // the previous one rather than letting the needle spin.
    if (Math.hypot(forward.x, forward.z) < 1e-3) return
    const heading = THREE.MathUtils.radToDeg(Math.atan2(forward.x, -forward.z))
    if (last.current !== null && Math.abs(heading - last.current) < 0.1) return
    last.current = heading
    // Facing east puts north on your left, so the needle turns the opposite
    // way to the camera.
    document
      .querySelector<HTMLElement>('[data-sheet]')
      ?.style.setProperty('--sheet-heading', `${-heading}deg`)
  })

  return null
}
