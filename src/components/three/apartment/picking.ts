import * as THREE from 'three'
import type { ApartmentView, Target } from './apartmentView'

/**
 * Finds what a pointer means, in screen space.
 *
 * A bulb across the room is a few pixels wide, so testing rays against the
 * geometry would ask for a marksman. Instead each thing's box is projected to
 * the screen, grown to a thumb-sized rectangle, and the nearest one wins.
 */

const MIN_HALF = 22
const MARGIN = 8

export type Pick = {
  target: Target
  /** Centre on the stage, in CSS pixels. */
  x: number
  /** Top edge, where a label goes. */
  top: number
}

const corner = new THREE.Vector3()
const eye = new THREE.Vector3()
const centre = new THREE.Vector3()

export function pick(
  view: ApartmentView,
  camera: THREE.Camera,
  size: { width: number; height: number },
  px: number,
  py: number,
  wanted: (target: Target) => boolean
): Pick | null {
  const roomToWorld = new THREE.Matrix4().copy(view.uniforms.uRoomInverse.value).invert()
  const found: { pick: Pick; score: number; at: THREE.Vector3 }[] = []

  for (const target of view.targets) {
    if (!wanted(target)) continue
    for (const box of target.boxes) {
      let x0 = Infinity
      let x1 = -Infinity
      let y0 = Infinity
      let y1 = -Infinity
      let behind = false
      for (let i = 0; i < 8; i++) {
        corner
          .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
          .applyMatrix4(roomToWorld)
          .applyMatrix4(camera.matrixWorldInverse)
        if (corner.z > -0.05) behind = true
        corner.applyMatrix4(camera.projectionMatrix)
        const x = ((corner.x + 1) / 2) * size.width
        const y = ((1 - corner.y) / 2) * size.height
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
      if (behind) continue
      const cx = (x0 + x1) / 2
      const cy = (y0 + y1) / 2
      const hw = Math.max((x1 - x0) / 2 + MARGIN, MIN_HALF)
      const hh = Math.max((y1 - y0) / 2 + MARGIN, MIN_HALF)
      const dx = Math.abs(px - cx) / hw
      const dy = Math.abs(py - cy) / hh
      if (dx > 1 || dy > 1) continue
      found.push({
        pick: { target, x: cx, top: y0 },
        score: Math.max(dx, dy),
        at: box.getCenter(new THREE.Vector3()),
      })
    }
  }

  found.sort((a, b) => a.score - b.score)
  eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(view.uniforms.uRoomInverse.value)
  for (const { pick: candidate, at } of found) {
    // A lamp in the next room must not answer through the wall.
    if (!view.isBlocked(eye, centre.copy(at))) return candidate
  }
  return null
}
