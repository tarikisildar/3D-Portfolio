import * as THREE from 'three'
import type { Chapter, FloorPlan } from '@/data/chapters'
import type { Shot } from '../shots'
import type { Ground, Spot } from '../walk/ground'
import { walker } from '../walk/walker'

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

/** The view of somebody standing on the plan, looking a little down. */
export function standingShot({ x, z, heading }: { x: number; z: number; heading: number }, toWorld: THREE.Matrix4): Shot {
  const turn = new THREE.Euler(-0.14, -THREE.MathUtils.degToRad(heading), 0, 'YXZ')
  return {
    position: new THREE.Vector3(x, WALKING_HEIGHT, z).applyMatrix4(toWorld),
    quaternion: new THREE.Quaternion()
      .setFromRotationMatrix(new THREE.Matrix4().extractRotation(toWorld))
      .multiply(new THREE.Quaternion().setFromEuler(turn)),
    fov: 47,
  }
}

/** Corners cut off a path, close enough together for a curve not to stray from it. */
function soften(corners: Spot[]) {
  const APART = 0.3
  const points: Spot[] = [corners[0]]
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1]
    const b = corners[i]
    const parts = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / APART))
    for (let n = 1; n <= parts; n++) points.push({ x: a.x + ((b.x - a.x) * n) / parts, z: a.z + ((b.z - a.z) * n) / parts })
  }
  return points.map((p, i) => {
    const [before, after] = [points[i - 1], points[i + 1]]
    if (!before || !after) return p
    return { x: (before.x + 2 * p.x + after.x) / 4, z: (before.z + 2 * p.z + after.z) / 4 }
  })
}

/**
 * Finds the way between two places in the flat through its doorways, so the
 * camera never passes through a wall, and round the furniture if the floor has
 * been surveyed. Returns the points in between, in world space, and whether the
 * two are in different rooms, or null when either end is above the ceiling.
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

  /**
   * Where to put one's feet under a camera. One that hangs over a sofa by the
   * wall is nearest to the floor behind that wall, so look towards the middle
   * of its own room instead.
   */
  const footing = (ground: Ground, eye: Spot, room: number): Spot => {
    const [x0, z0, x1, z1] = plan.rooms[room] ?? [eye.x, eye.z, eye.x, eye.z]
    for (let part = 0; part < 1; part += 0.04) {
      const at = { x: eye.x + ((x0 + x1) / 2 - eye.x) * part, z: eye.z + ((z0 + z1) / 2 - eye.z) * part }
      const spot = ground.nearest(at, 0.12)
      if (spot) return spot
    }
    return ground.nearest(eye) ?? eye
  }

  return (from: THREE.Vector3, to: THREE.Vector3) => {
    const a = from.clone().applyMatrix4(toRoom)
    const b = to.clone().applyMatrix4(toRoom)
    if (a.y > CEILING || b.y > CEILING) return null
    const start = roomAt(a)
    const end = roomAt(b)
    const apart = start !== end
    // Round the furniture, once it is known where that stands.
    const ground = walker.getGround()
    const footA = ground && footing(ground, a, start)
    const way = footA && ground.path(footA, footing(ground, b, end))
    if (ground && way) {
      const flat = Math.hypot(b.x - a.x, b.z - a.z)
      if (flat < 0.3) return { points: [], apart }
      const points = soften([footA, ...way]).map(({ x, z }) =>
        new THREE.Vector3(x, WALKING_HEIGHT, z).applyMatrix4(toWorld)
      )
      return { points, apart }
    }

    if (start < 0 || end < 0) return null
    const doors = doorsBetween(start, end)
    if (!doors) return null

    if (doors.length === 0) {
      if (a.distanceTo(b) < 1) return { points: [], apart }
      const middle = a.clone().lerp(b, 0.5)
      middle.y = Math.min(HEADROOM, Math.max(a.y, b.y) + RISE)
      return { points: [middle.applyMatrix4(toWorld)], apart }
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
    return { points: points.map((p) => p.applyMatrix4(toWorld)), apart }
  }
}
