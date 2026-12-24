'use client'

import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { arrival } from './arrival/arrival'

/**
 * How many pixels the room is drawn with: as many as the screen has, up to
 * two each way, once the picture stands still, and fewer while the camera
 * moves, when nobody can tell and every millisecond counts.
 *
 * The change always happens inside a frame, right before the room is drawn, so
 * the emptied canvas is never seen. Going down hides in the movement that
 * causes it; going up is one more frame of a still picture.
 */

const MOVING = 1.5
const STILL = 2
/** Milliseconds without movement that count as standing still. */
const SETTLED = 180

/**
 * Most pixels in a picture. Each takes some 40 bytes with its samples, depth
 * and what is on the screen, and a phone gives a page little before it
 * reloads it.
 */
const MOST = 6e6
const MOST_SMALL = 2.4e6

function pixelRatio(width: number, height: number, most: number) {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
  const small = memory <= 4 || window.matchMedia('(pointer: coarse)').matches
  const affordable = Math.sqrt((small ? MOST_SMALL : MOST) / Math.max(1, width * height))
  return Math.max(1, Math.min(window.devicePixelRatio || 1, most, affordable))
}

/**
 * The ratio in use. The Canvas is handed the same number as its `dpr`: it sets
 * that again whenever it renders, and would undo a change it had not heard of.
 */
let current: number | null = null
export const currentPixelRatio = () =>
  (current ??= pixelRatio(window.innerWidth, window.innerHeight * 0.66, MOVING))

export function Sharpness() {
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)
  const invalidate = useThree((state) => state.invalidate)
  const last = useRef({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), at: 0 })
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  useFrame(({ camera, setDpr, viewport }) => {
    const { position, quaternion, at } = last.current
    const now = performance.now()
    const moving =
      arrival.get().phase === 'rising' ||
      position.distanceToSquared(camera.position) > 1e-8 ||
      Math.abs(quaternion.dot(camera.quaternion)) < 1 - 1e-9
    if (moving) {
      position.copy(camera.position)
      quaternion.copy(camera.quaternion)
      last.current.at = now
      window.clearTimeout(timer.current)
      // With nothing moving there may be no next frame to notice it in.
      timer.current = window.setTimeout(() => invalidate(), SETTLED + 20)
    }
    const still = !moving && now - at > SETTLED
    const next = pixelRatio(width, height, still ? STILL : MOVING)
    // In between, it stays as it is.
    if (next === viewport.dpr || (!still && !moving && next < viewport.dpr)) return
    current = next
    setDpr(next)
  })
  return null
}
