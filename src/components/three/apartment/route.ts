import * as THREE from 'three'
import type { Chapter, FloorPlan } from '@/data/chapters'
import type { Shot } from '../shots'

/** Walking pace is for eye level; anything higher than this flies. In metres. */
const CEILING = 2.55
/** How far a step across a room rises, to clear lampshades and chair backs. */
const RISE = 0.28
const HEADROOM = 2.1
const WALKING_HEIGHT = 1.6

export function roomToWorld(chapter: Chapter) {
  const { position, rotation, scale } = chapter.transform
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3().setScalar(scale)
  )
}

/** Where a camera stands on the floor plan and which way it faces, in degrees from up. */
export function planPose(shot: Shot, chapter: Chapter) {
  const toRoom = roomToWorld(chapter).invert()
  const at = shot.position.clone().applyMatrix4(toRoom)
  const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(shot.quaternion).transformDirection(toRoom)
  return { x: at.x, z: at.z, heading: THREE.MathUtils.radToDeg(Math.atan2(facing.x, -facing.z)) }
}

/**
 * Finds the way between two places in the flat through its doorways, so the
 * camera never passes through a wall. Returns the points in between, in world
 * space, or null when either end is above the ceiling.
 */
export function createRoute(plan: FloorPlan, toWorld: THREE.Matrix4) {
  const toRoom = toWorld.clone().invert()
  const roomAt = (p: THREE.Vector3) =>
    plan.rooms.findIndex(([x0, z0, x1, z1]) => p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1)

  const doorsBetween = (from: number, to: number) => {
    // Breadth first; there are only ever a handful of rooms.
    const queue: { room: number; via: FloorPlan['doorways'] }[] = [{ room: from, via: [] }]
    const seen = new Set([from])
    for (const step of queue) {
      if (step.room === to) return step.via
      for (const door of plan.doorways) {
        if (!door.joins.includes(step.room)) continue
        const next = door.joins[0] === step.room ? door.joins[1] : door.joins[0]
        if (seen.has(next)) continue
        seen.add(next)
        queue.push({ room: next, via: [...step.via, door] })
      }
    }
    return null
  }

  return (from: THREE.Vector3, to: THREE.Vector3) => {
    const a = from.clone().applyMatrix4(toRoom)
    const b = to.clone().applyMatrix4(toRoom)
    if (a.y > CEILING || b.y > CEILING) return null
    const start = roomAt(a)
    const end = roomAt(b)
    if (start < 0 || end < 0) return null
    const doors = doorsBetween(start, end)
    if (!doors) return null

    if (doors.length === 0) {
      if (a.distanceTo(b) < 1) return []
      const middle = a.clone().lerp(b, 0.5)
      middle.y = Math.min(HEADROOM, Math.max(a.y, b.y) + RISE)
      return [middle.applyMatrix4(toWorld)]
    }
    // Straight through each opening: a point on either side of it, or the
    // curve would cut the corner of the frame.
    const points: THREE.Vector3[] = []
    let room = start
    for (const { joins, at: [x, z], run } of doors) {
      const side = joins[0] === room ? 0 : 1
      const forward = b.x > a.x ? 1 : -1
      points.push(
        new THREE.Vector3(x - run[side] * forward, WALKING_HEIGHT, z),
        new THREE.Vector3(x + run[1 - side] * forward, WALKING_HEIGHT, z)
      )
      room = joins[1 - side]
    }
    return points.map((p) => p.applyMatrix4(toWorld))
  }
}
