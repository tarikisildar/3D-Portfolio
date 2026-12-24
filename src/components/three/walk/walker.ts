import * as THREE from 'three'
import { reducedMotion } from '../motion'
import type { Ground, Spot } from './ground'

/**
 * Whoever is walking round the flat: where they stand, which way they look,
 * and what their hands ask for. One object, stepped once per frame by the
 * camera rig, which draws what it says; Walk.tsx feeds it keys, drags and
 * clicks. Kept out of React for the same reason the rig is.
 *
 * All of it in metres of the room, headings in radians clockwise from -z.
 */

/** Eye height and lens once under way; a viewpoint may have others. */
const EYES = 1.6
const LENS = 47
/** On an upright screen, which would otherwise show a slice of the room. */
const LENS_UPRIGHT = 62
/** Metres per second, strolling. */
const PACE = 1.75
/** How quickly that is reached and lost again, per second. */
const GATHER = 7
/** Slowing down towards the end of a path, in metres per second squared. */
const EASE_OFF = 2.6
/** Radians per second: with the keys, and at most along a path. */
const KEY_TURN = 1.9
const PATH_TURN = 2.1
/** How quickly the view follows what it is asked for. */
const LOOK_DAMPING = 11
const LOOK_DOWN = THREE.MathUtils.degToRad(58)
const LOOK_UP = THREE.MathUtils.degToRad(48)
/** Where eyes rest while walking. */
const REST = THREE.MathUtils.degToRad(-8)
/** Less than this up or down is a hand that wavers, not somebody choosing where to look. */
const WAVER = THREE.MathUtils.degToRad(7)
/** On a path one heads for a point this far along it, which rounds its corners. */
const LEAD = 0.35
/** Shorter trips are a step to the side; nobody turns their head for those. */
const TURN_FROM = 0.8
/** With reduced motion there is no gliding: one press is one step, or one turn. */
const LEAP = 0.4
const LEAP_TURN = Math.PI / 8

export type Move = 'ahead' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight'
type Pose = { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number }
type Trip = { way: Spot[]; lengths: number[]; total: number; done: number; turning: boolean; stuck: number }

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const { damp, clamp } = THREE.MathUtils

const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())

const position = new THREE.Vector3()
const ahead = new THREE.Vector3()
const turned = new THREE.Quaternion()
const angles = new THREE.Euler(0, 0, 0, 'YXZ')

const toRoom = new THREE.Matrix4()
const toWorld = new THREE.Matrix4()
const roomTurn = new THREE.Quaternion()
const held = new Set<Move>()

let ground: Ground | null = null
let on = false
let at = { x: 0, z: 0 }
let height = EYES
let lens = LENS
let usual = LENS
let heading = 0
let pitch = 0
let wanted = { heading: 0, pitch: 0 }
let speed = { x: 0, z: 0, turn: 0 }
let trip: Trip | null = null
/** Away from the viewpoint, so with one's own eyes instead of its framing. */
let afoot = false
/** The visitor has chosen how high to look. */
let raised = false
/** How high they look unless the visitor chooses. */
let home = 0
/** The eyes are going back to where they rest. */
let settling = false
/** Keys are down that make one walk. */
let striding = false
let walked = false

function setOff() {
  afoot = true
  if (!raised) {
    home = wanted.pitch = REST
    settling = true
  }
  if (!walked) {
    walked = true
    tell()
  }
  for (const listener of starts) listener()
}
const starts = new Set<() => void>()

/** Where one is on a trip after so many metres. */
function along({ way, lengths, total }: Trip, metres: number): Spot {
  let rest = clamp(metres, 0, total)
  for (let i = 1; i < way.length; i++) {
    if (rest <= lengths[i] || i === way.length - 1) {
      const t = lengths[i] ? Math.min(1, rest / lengths[i]) : 1
      return { x: way[i - 1].x + (way[i].x - way[i - 1].x) * t, z: way[i - 1].z + (way[i].z - way[i - 1].z) * t }
    }
    rest -= lengths[i]
  }
  return way[0]
}

export const walker = {
  /** For the hint, which goes once somebody has walked. */
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  hasWalked: () => walked,
  /** Called whenever a walk sets off on foot. */
  onStart(listener: () => void) {
    starts.add(listener)
    return () => {
      starts.delete(listener)
    }
  },

  setGround(next: Ground | null) {
    ground = next
  },
  getGround: () => ground,
  /** Standing on their own feet, as opposed to being flown somewhere. */
  isOn: () => on,
  where: (): Spot & { heading: number } => ({ ...at, heading }),
  /** Where a trip under way will end. */
  goal: () => (trip ? trip.way[trip.way.length - 1] : null),

  /** Take over from the camera, exactly as it stands. */
  take(pose: Pose, room: THREE.Matrix4, aspect: number) {
    usual = aspect < 1.2 ? LENS_UPRIGHT : LENS
    toWorld.copy(room)
    toRoom.copy(room).invert()
    roomTurn.setFromRotationMatrix(new THREE.Matrix4().extractRotation(room))
    position.copy(pose.position).applyMatrix4(toRoom)
    ahead.set(0, 0, -1).applyQuaternion(pose.quaternion).transformDirection(toRoom)
    at = { x: position.x, z: position.z }
    height = position.y
    lens = pose.fov
    heading = Math.atan2(ahead.x, -ahead.z)
    pitch = Math.asin(clamp(ahead.y, -1, 1))
    home = pitch
    wanted = { heading, pitch }
    speed = { x: 0, z: 0, turn: 0 }
    trip = null
    afoot = false
    raised = settling = striding = false
    on = true
  },
  release() {
    on = false
    trip = null
    held.clear()
  },

  /** A key goes down. False if there is nothing to be done with it. */
  press(move: Move) {
    if (!on) return
    if (!reducedMotion()) {
      held.add(move)
      return
    }
    trip = null
    if (move === 'turnLeft' || move === 'turnRight') {
      heading = wanted.heading = wrap(heading + (move === 'turnLeft' ? -LEAP_TURN : LEAP_TURN))
    } else if (ground) {
      const way = heading + { ahead: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 }[move]
      at = ground.step(ground.nearest(at) ?? at, Math.sin(way) * LEAP, -Math.cos(way) * LEAP)
      setOff()
    }
  },
  lift: (move: Move) => held.delete(move),
  letGo: () => held.clear(),

  /** Turn the head, in radians to the right and up. */
  look(right: number, up: number) {
    wanted.heading += right
    if (up) {
      if (settling) wanted.pitch = pitch
      settling = false
      wanted.pitch = clamp(wanted.pitch + up, -LOOK_DOWN, LOOK_UP)
      raised = Math.abs(wanted.pitch - home) > WAVER
    }
    if (trip) trip.turning = false
  },

  /** Walk to a place, round whatever stands in between. False if there is no way. */
  goTo(spot: Spot) {
    if (!on || !ground) return false
    const way = ground.path(at, spot)
    if (!way) return false
    if (reducedMotion()) {
      at = { ...way[way.length - 1] }
      setOff()
      return true
    }
    way.unshift({ ...at })
    const lengths = way.map((p, i) => (i ? Math.hypot(p.x - way[i - 1].x, p.z - way[i - 1].z) : 0))
    const total = lengths.reduce((sum, length) => sum + length, 0)
    if (total < 0.05) return false
    trip = { way, lengths, total, done: 0, turning: total > TURN_FROM, stuck: 0 }
    setOff()
    return true
  },

  /** One frame of it. True while there is more to come. */
  step(dt: number) {
    if (!on) return false
    const still = reducedMotion()
    const forward = Number(held.has('ahead')) - Number(held.has('back'))
    const aside = Number(held.has('right')) - Number(held.has('left'))
    const turning = Number(held.has('turnRight')) - Number(held.has('turnLeft'))

    // What the feet want, in metres per second.
    let vx = 0
    let vz = 0
    if (forward || aside) {
      trip = null
      if (!striding) setOff()
      striding = true
      const pace = PACE / Math.hypot(forward, aside)
      const sin = Math.sin(heading)
      const cos = Math.cos(heading)
      vx = (sin * forward + cos * aside) * pace
      vz = (-cos * forward + sin * aside) * pace
    } else if (trip) {
      while (trip.done < trip.total) {
        const carrot = along(trip, trip.done)
        if (Math.hypot(carrot.x - at.x, carrot.z - at.z) >= LEAD) break
        trip.done += 0.02
      }
      const carrot = along(trip, trip.done)
      const dx = carrot.x - at.x
      const dz = carrot.z - at.z
      const near = Math.hypot(dx, dz)
      const left = near + Math.max(0, trip.total - trip.done)
      if (left < 0.015 || trip.stuck > 0.8) trip = null
      else {
        let pace = Math.min(PACE, Math.sqrt(2 * EASE_OFF * left))
        if (trip.turning) {
          const further = along(trip, trip.done + 0.7)
          const off = wrap(Math.atan2(further.x - at.x, -(further.z - at.z)) - wanted.heading)
          // Close to the end the bearing swings round wildly; keep looking ahead.
          if (left > 0.45) wanted.heading += clamp(off * 3, -PATH_TURN, PATH_TURN) * dt
          // Look round first, then walk.
          pace *= Math.max(0.12, Math.cos(Math.min(Math.abs(off), Math.PI / 2)))
        }
        vx = (dx / near) * pace
        vz = (dz / near) * pace
      }
    }
    if (!forward && !aside) striding = false
    speed.x = damp(speed.x, vx, GATHER, dt)
    speed.z = damp(speed.z, vz, GATHER, dt)
    if (!vx && !vz && Math.hypot(speed.x, speed.z) < 0.01) speed.x = speed.z = 0

    if (ground && (speed.x || speed.z)) {
      const from = at
      if (ground.fits(at.x, at.z)) at = ground[trip ? 'step' : 'stride'](at, speed.x * dt, speed.z * dt)
      else {
        // A viewpoint can lean out over a worktop: back on one's feet first.
        const free = ground.nearest(at)
        if (free) {
          const dx = free.x - at.x
          const dz = free.z - at.z
          const far = Math.hypot(dx, dz)
          const reach = Math.min(1, (PACE * 0.7 * dt) / Math.max(far, 1e-6))
          // To the spot itself at the last, or rounding could leave us beside it.
          at = reach === 1 ? free : { x: at.x + dx * reach, z: at.z + dz * reach }
        }
      }
      const moved = Math.hypot(at.x - from.x, at.z - from.z)
      if (trip) trip.stuck = moved < 0.15 * dt && Math.hypot(vx, vz) > 0.4 ? trip.stuck + dt : 0
      // Leaning on a wall is not walking.
      if (!trip && moved < 1e-5) speed.x = speed.z = 0
    }

    speed.turn = damp(speed.turn, turning * KEY_TURN, LOOK_DAMPING, dt)
    if (!turning && Math.abs(speed.turn) < 0.005) speed.turn = 0
    if (speed.turn) {
      wanted.heading += speed.turn * dt
      if (trip) trip.turning = false
    }

    const settle = (now: number, goal: number, rate: number, close: number) =>
      still || Math.abs(goal - now) < close ? goal : damp(now, goal, rate, dt)
    heading = settle(heading, wanted.heading, LOOK_DAMPING, 2e-4)
    pitch = settle(pitch, wanted.pitch, settling ? 2.5 : LOOK_DAMPING, 2e-4)
    if (afoot) {
      height = settle(height, EYES, 3, 5e-4)
      lens = settle(lens, usual, 2.5, 5e-3)
    }

    return Boolean(
      trip ||
        speed.x ||
        speed.z ||
        speed.turn ||
        turning ||
        heading !== wanted.heading ||
        pitch !== wanted.pitch ||
        (afoot && (height !== EYES || lens !== usual))
    )
  },

  /** What there is to see from here. */
  write(pose: Pose) {
    pose.position.set(at.x, height, at.z).applyMatrix4(toWorld)
    pose.quaternion.copy(roomTurn).multiply(turned.setFromEuler(angles.set(pitch, -heading, 0)))
    pose.fov = lens
  },
}
