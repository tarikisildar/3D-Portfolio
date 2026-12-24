'use client'

import { useRef, useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import * as THREE from 'three'
import type { Shot } from './shots'
import { fovForAspect } from './arrival/overview'
import { reducedMotion } from './motion'
import { rigState } from './rigState'
import { onStageHeight } from './stageStatus'
import { walker } from './walk/walker'

/** Seconds of travel, before the distance term. */
const BASE_DURATION = 1.1
/** Extra seconds per world-unit travelled, so big moves are not rushed. */
const SECONDS_PER_UNIT = 0.16
const MAX_DURATION = 3.4

/**
 * Below this, a move is a small reframe within one area and should go straight
 * there. Above it, the camera is crossing the space and gets lifted into an arc.
 */
const ARC_MIN_DISTANCE = 2.5
const ARC_RATIO = 0.22
const MAX_ARC_HEIGHT = 2.2

/** Smootherstep: zero velocity *and* zero acceleration at both ends. */
function ease(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

/**
 * Frames can be far apart when the render loop is idling on demand, so a raw
 * delta after a long pause would consume an entire move in one step. Clamp to
 * roughly two frames at 30fps.
 */
const MAX_DELTA = 1 / 15

/**
 * Scroll drift: while the page scrolls up over the stage, the camera orbits a
 * few degrees around what it is looking at and eases in a touch. Small enough
 * that the shot still reads as the same shot; enough that the furniture shifts
 * against the walls behind it, which is what tells you this is a space and
 * not a picture of one.
 */
const DRIFT_YAW = THREE.MathUtils.degToRad(6)
/** Fraction of the distance to the subject closed at full drift. */
const DRIFT_DOLLY = 0.08
/** Used when the centre ray hits nothing, e.g. a shot looking out a window. */
const DRIFT_FALLBACK_DISTANCE = 5
/** How quickly the camera catches up with the scroll position, per second. */
const DRIFT_DAMPING = 6

/** How quickly the picture re-centres when the stage changes height. */
const STAGE_DAMPING = 7
/** Moves on foot take longer than flights: it is indoors. */
const WALK_SECONDS_PER_UNIT = 0.3
const MAX_WALK = 4.4
/** Seconds a turn of the head takes per radian, however short the way. */
const SECONDS_PER_RADIAN = 1.1
/** Room a camera needs on either side to go straight, in world units. */
const ELBOWS = 0.28
/** World units of climb beyond which a move is between overview and inside. */
const DIVE_HEIGHT = 3
const DIVE_SECONDS = 2.6
/**
 * Stepping back or closer without turning, as when the panel opens beside the
 * overview: only making room, so it is over quickly.
 */
const REFRAME_SECONDS = 1.1
const REFRAME_TURN = 0.12
/** On a cold load, how long the walls rise before the camera sets off. */
const RISE_FIRST = 0.55
/** How far ahead the camera's attention is when standing in the room. */
const DIVE_FOCUS = 3

const WORLD_UP = new THREE.Vector3(0, 1, 0)
const _angles = new THREE.Euler()
const _from = new THREE.Vector3()
const _aside = new THREE.Vector3()
const _probe = new THREE.Raycaster()

/** The way round from one heading to another, the shorter one. */
const wrap = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI))
const anglesOf = (q: THREE.Quaternion) => {
  const { x, y, z } = new THREE.Euler().setFromQuaternion(q, 'YXZ')
  return { tilt: x, heading: y, roll: z }
}

/** Whether a camera can go straight from one place to another without brushing past anything. */
function isClear(scene: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const direction = b.clone().sub(a)
  const length = direction.length()
  direction.divideScalar(length)
  _aside.crossVectors(direction, WORLD_UP).setLength(ELBOWS)
  // The ends may be close to a wall: somebody chose to put the camera there.
  const margin = Math.min(ELBOWS * 2.5, length / 3)
  return [0, -1, 1].every((side) => {
    _probe.set(_from.copy(a).addScaledVector(_aside, side).addScaledVector(direction, side ? margin : 0), direction)
    _probe.far = side ? length - 2 * margin : length
    return !_probe.intersectObjects(scene.children, true).some(({ object }) => (object as THREE.Mesh).isMesh)
  })
}

/**
 * Arrival: each time a room is put in place, the camera starts high over it,
 * looking straight down the way the map does, and lands in the shot. It is the
 * last leg of the journey the map transition begins, and on a cold load it is
 * the first thing the site does.
 */
const INTRO_DURATION = 2.8
/**
 * How much of the frame's narrow side the floor plan's diagonal spans at the
 * start. Over 1 lets the corners run off the frame: the plan is turned to the
 * shot's heading, so fitting the whole diagonal leaves it small in a wide
 * frame. A tall phone frame fits the plan's width, which needs less.
 */
const INTRO_FILL_WIDE = 1.4
const INTRO_FILL_TALL = 1.05
/** How far behind the centre the descent starts, in footprint radii. */
const INTRO_SETBACK = 0.3

export type RigIntro = {
  /** Changes once per room; a new key plays the arrival again. */
  key: string
  /** Centre of the room's floor plan, in world space. */
  centre: THREE.Vector3
  /** Half the diagonal of the room's floor plan. */
  footprint: number
}

/**
 * Overhead pose above the room, turned so the top of the screen points the way
 * the destination shot faces. The descent then only has to tip forward rather
 * than also spin around to find its heading.
 */
function introPose(shot: Shot, intro: RigIntro, fov: number, aspect: number) {
  const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(shot.quaternion)
  facing.y = 0
  if (facing.lengthSq() < 1e-6) facing.set(0, 0, -1)
  facing.normalize()

  // Height at which the plan's diagonal spans the frame's narrower side.
  // Sizing from the plan rather than a bounding sphere matters: a sphere
  // counts wall height and anything poking out of the room, so it left one
  // room tiny and cropped another.
  const halfView = Math.tan(THREE.MathUtils.degToRad(fov) / 2) * Math.min(1, aspect)
  const fill = aspect >= 1 ? INTRO_FILL_WIDE : INTRO_FILL_TALL
  const height = intro.footprint / (halfView * fill)

  const eye = intro.centre
    .clone()
    .addScaledVector(facing, -intro.footprint * INTRO_SETBACK)
    .addScaledVector(WORLD_UP, height)
  // Matrix4.lookAt uses the camera convention (looking down -Z), so this is
  // the orientation a camera at `eye` needs to face the centre.
  const look = new THREE.Matrix4().lookAt(eye, intro.centre, facing)
  return {
    position: eye,
    quaternion: new THREE.Quaternion().setFromRotationMatrix(look),
    facing,
  }
}

type CameraRigProps = {
  /** Where the camera should end up. Changing this starts a new move. */
  shot: Shot
  /**
   * Jump straight to the shot instead of animating. Used for the very first
   * frame, so visitors do not watch the camera fly in from nowhere.
   */
  immediate?: boolean
  /**
   * Reports whether a move is in flight, so the parent can hold the render
   * loop open for the duration.
   */
  onMovingChange?: (moving: boolean) => void
  /** Room to arrive into from overhead; see INTRO_DURATION. */
  intro?: RigIntro | null
  /**
   * Appear here instead of overhead: the view the drawn plan on the page was
   * made for, so the walls can rise out of its lines.
   */
  start?: Shot | null
  /**
   * Wait at the overhead start instead of descending. Set while the map
   * transition still covers the stage, so the arrival is seen rather than
   * played behind the curtain, and the map lifts onto a view of the plan.
   */
  holdIntro?: boolean
  /**
   * Called with the intro's key once the camera is in its starting pose for
   * that room, so the room can stay hidden until then. Without it, the frame
   * or two before the overhead pose showed the room from the default camera:
   * a black, meaningless view on every load.
   */
  onPlaced?: (key: string) => void
  /**
   * Points to walk through between two places at eye level, and whether they
   * are in different rooms, or null to fly as usual. A room with a ceiling
   * cannot be crossed over the top of its walls.
   */
  route?: (from: THREE.Vector3, to: THREE.Vector3) => { points: THREE.Vector3[]; apart: boolean } | null
  /** Set while inside: once in the shot the visitor walks on from there. */
  onFoot?: boolean
  /** Counts the times a shot was asked for, as one may walk off and want it again. */
  visit?: number
  /** From metres in the room to the scene, for the walker. */
  room?: THREE.Matrix4
}

/**
 * Drives the scene camera between shots.
 *
 * Two things this does that the previous implementation did not:
 *
 *  - Turns by heading and tilt instead of lerping a look-at point, so turns
 *    happen at a constant angular rate rather than whipping through the middle,
 *    and the horizon stays level on the way.
 *  - Lifts long moves into a vertical arc. Rooms are modelled dollhouse-style
 *    with half-height walls, so a straight line between two shots on opposite
 *    sides of an apartment would plough through the furniture and the dividing
 *    walls. Rising over the top reads as intentional, and is the same move the
 *    map transition will use between cities.
 *
 * All animation state is in refs. The old version kept it in module-level
 * mutable singletons, which survived hot reloads incorrectly and double-applied
 * under StrictMode's double mount.
 */
export function CameraRig({
  shot,
  immediate = false,
  onMovingChange,
  intro,
  start: opening,
  holdIntro = false,
  onPlaced,
  route,
  onFoot = false,
  visit = 0,
  room,
}: CameraRigProps) {
  const cameraRef = useRef<THREE.PerspectiveCamera>(null)
  const invalidate = useThree((s) => s.invalidate)
  const scene = useThree((s) => s.scene)
  // Shots are adapted to the viewport's real shape; see fovForAspect.
  const canvasWidth = useThree((s) => s.size.width)
  const canvasHeight = useThree((s) => s.size.height)
  const aspect = canvasWidth / canvasHeight
  /** Height the view is composed for; eases when a page shows more or less. */
  const composed = useRef(0)
  useEffect(() => onStageHeight(() => invalidate()), [invalidate])

  // Keep the latest callback in a ref so starting a move does not depend on the
  // parent memoising it.
  const notify = useRef(onMovingChange)
  notify.current = onMovingChange
  const placed = useRef(onPlaced)
  placed.current = onPlaced

  // Animation state.
  const elapsed = useRef(0)
  const duration = useRef(0)
  const animating = useRef(false)
  /** World-space height the arc should peak at, or null for a straight move. */
  const apexY = useRef<number | null>(null)
  /** The path of a move on foot, or null while flying. */
  const walk = useRef<THREE.CatmullRomCurve3 | null>(null)
  /**
   * Between the overview and a place inside: what the camera keeps in view on
   * the way, as `introLook` does for the arrival. Null for any other move.
   */
  const dive = useRef<{ from: THREE.Vector3; to: THREE.Vector3; down: boolean } | null>(null)
  /** Whether a move on foot turns to face its own direction. */
  const glance = useRef(false)
  /** Where the turn of a move starts and how far it goes. */
  const turn = useRef({ from: anglesOf(new THREE.Quaternion()), by: anglesOf(new THREE.Quaternion()) })
  /** What the last move was for. */
  const errand = useRef({ onFoot: false, visit: 0 })
  const foot = useRef({ onFoot, room })
  foot.current = { onFoot, room }
  /** True while playing the arrival, which follows its own landing curve. */
  const landing = useRef(false)
  /** Key of the last room the arrival played for. */
  const introKey = useRef<string | null>(null)
  /**
   * What the arrival looks at: from the middle of the plan to the thing the
   * destination shot is framed on. Aiming at a moving point, rather than
   * slerping between the two orientations, keeps the room in frame all the
   * way down; the slerp let a large flat slide out of view mid-descent.
   */
  const introLook = useRef({
    from: new THREE.Vector3(),
    to: new THREE.Vector3(),
    facing: new THREE.Vector3(),
  })

  const from = useRef({
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    fov: 45,
  })
  const to = useRef<Shot | null>(null)

  // The pose the shot animation produces, before scroll drift is layered on
  // top. Kept apart from the camera so a move interrupted while scrolled
  // starts from the shot path, not from the drifted view.
  const base = useRef({
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    /** As authored; adapted to the stage's shape when it is applied. */
    fov: 45,
  })
  /** Scroll progress through the stage, 0..1: where it is and where it is headed. */
  const drift = useRef(0)
  const driftTarget = useRef(0)
  /** Distance from the shot's camera to the thing at the centre of frame. */
  const pivotDistance = useRef(DRIFT_FALLBACK_DISTANCE)

  // Scratch objects, reused every frame so the loop allocates nothing.
  const scratchPos = useRef(new THREE.Vector3())
  const scratchMid = useRef(new THREE.Vector3())
  const scratchPivot = useRef(new THREE.Vector3())
  const scratchYaw = useRef(new THREE.Quaternion())
  const scratchUp = useRef(new THREE.Vector3())
  const scratchLook = useRef(new THREE.Matrix4())

  // Scroll only sets a target; the frame loop eases towards it, so a flick of
  // the wheel reads as a glide rather than a jolt.
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      if (reduced.matches) {
        driftTarget.current = 0
      } else {
        // The stage is fixed and the content scrolls over it, so it is fully
        // covered after one stage height; drift across exactly that span.
        const stagePx = rigState.stage || window.innerHeight * 0.6
        driftTarget.current = THREE.MathUtils.clamp(window.scrollY / stagePx, 0, 1)
      }
      invalidate()
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    reduced.addEventListener('change', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      reduced.removeEventListener('change', update)
    }
  }, [invalidate])

  // Orbit around what the shot is framed on, found by looking down the centre
  // of the lens. Rooms differ threefold in size, so a fixed pivot distance
  // would swing a small room wildly and barely move a large one.
  useEffect(() => {
    const raycaster = new THREE.Raycaster(
      shot.position,
      new THREE.Vector3(0, 0, -1).applyQuaternion(shot.quaternion),
      0.05,
      60
    )
    const hit = raycaster
      .intersectObjects(scene.children, true)
      .find((h) => (h.object as THREE.Mesh).isMesh)
    pivotDistance.current = hit
      ? THREE.MathUtils.clamp(hit.distance, 1, 30)
      : DRIFT_FALLBACK_DISTANCE
  }, [shot, scene])

  useEffect(() => {
    const camera = cameraRef.current
    if (!camera) return
    let wait = 0

    // The window changed shape around somebody who is walking: no reason to move.
    const same = errand.current.visit === visit && errand.current.onFoot === onFoot
    errand.current = { onFoot, visit }
    if (walker.isOn()) {
      if (same && onFoot && shot === to.current) return
      walker.release()
    }

    // A new room has just been put in place: descend into it from above.
    if (intro && intro.key !== introKey.current) {
      if (immediate || reducedMotion()) {
        introKey.current = intro.key
        rigState.arrival = 1
        // No descent: the camera goes straight to the shot below.
        placed.current?.(intro.key)
      } else if (opening) {
        introKey.current = intro.key
        rigState.arrival = 1
        base.current.position.copy(opening.position)
        base.current.quaternion.copy(opening.quaternion)
        base.current.fov = opening.fov
        camera.position.copy(opening.position)
        camera.quaternion.copy(opening.quaternion)
        to.current = opening
        placed.current?.(intro.key)
        if (shot === opening) {
          invalidate()
          return
        }
        // Another page's view: wait for the walls, then go down to it.
        wait = RISE_FIRST
      } else {
        const fov = fovForAspect(shot.fov, aspect)
        const start = introPose(shot, intro, fov, aspect)
        base.current.position.copy(start.position)
        base.current.quaternion.copy(start.quaternion)
        camera.position.copy(start.position)
        camera.quaternion.copy(start.quaternion)
        base.current.fov = shot.fov
        to.current = shot
        rigState.arrival = 0
        placed.current?.(intro.key)

        if (holdIntro) {
          // Park overhead; the key stays unplayed so releasing the hold
          // re-enters here and starts the descent.
          if (animating.current) notify.current?.(false)
          animating.current = false
          landing.current = false
          invalidate()
          return
        }

        introKey.current = intro.key
        introLook.current.from.copy(intro.centre)
        // The point on the shot's line of sight level with the room's
        // centre in depth. Deliberately not a raycast: a ray can stop on
        // something right by the lens (a window, a light fitting), which put
        // the target in mid-air and let the room sink out of frame.
        const sight = new THREE.Vector3(0, 0, -1).applyQuaternion(shot.quaternion)
        const depth = Math.max(
          intro.centre.clone().sub(shot.position).dot(sight),
          1
        )
        introLook.current.to.copy(shot.position).addScaledVector(sight, depth)
        introLook.current.facing.copy(start.facing)
        from.current.position.copy(start.position)
        from.current.quaternion.copy(start.quaternion)
        from.current.fov = shot.fov
        apexY.current = null
        walk.current = null
        landing.current = true
        duration.current = INTRO_DURATION
        elapsed.current = 0
        animating.current = true
        notify.current?.(true)
        invalidate()
        return
      }
    }

    const isFirstPlacement = immediate || to.current === null || reducedMotion()

    if (isFirstPlacement) {
      base.current.position.copy(shot.position)
      base.current.quaternion.copy(shot.quaternion)
      camera.position.copy(shot.position)
      camera.quaternion.copy(shot.quaternion)
      base.current.fov = shot.fov
      to.current = shot
      if (animating.current) notify.current?.(false)
      animating.current = false
      landing.current = false
      invalidate()
      return
    }

    // Start from wherever the camera actually is, so interrupting a move
    // mid-flight continues smoothly instead of snapping.
    from.current.position.copy(base.current.position)
    from.current.quaternion.copy(base.current.quaternion)
    from.current.fov = base.current.fov
    landing.current = false

    const distance = from.current.position.distanceTo(shot.position)
    const start = anglesOf(from.current.quaternion)
    const end = anglesOf(shot.quaternion)
    turn.current = {
      from: start,
      by: { tilt: end.tilt - start.tilt, heading: wrap(end.heading - start.heading), roll: wrap(end.roll - start.roll) },
    }

    // Arc on ground-plane travel only: a purely vertical reframe needs no lift.
    const horizontal = Math.hypot(
      shot.position.x - from.current.position.x,
      shot.position.z - from.current.position.z
    )

    // An absolute apex, not an offset from the midpoint. Interrupting a move
    // leaves the camera high up mid-arc, and measuring from the midpoint would
    // make the next arc peak higher still — so repeatedly changing page during
    // a transition used to walk the camera up and away from the room.
    apexY.current =
      horizontal > ARC_MIN_DISTANCE
        ? Math.max(from.current.position.y, shot.position.y) +
          Math.min(horizontal * ARC_RATIO, MAX_ARC_HEIGHT)
        : null

    duration.current = Math.min(
      BASE_DURATION + distance * SECONDS_PER_UNIT,
      MAX_DURATION
    )
    dive.current = null
    const way = distance > 0.01 ? route?.(from.current.position, shot.position) : null
    // At eye level most of the furniture is below, so within a room there is
    // rarely a reason to go round it.
    const steps = way && (!way.apart && isClear(scene, from.current.position, shot.position) ? [] : way.points)
    walk.current = steps
      ? new THREE.CatmullRomCurve3([from.current.position.clone(), ...steps, shot.position.clone()], false, 'centripetal')
      : null
    if (walk.current) {
      const turning = Math.abs(turn.current.by.heading) * SECONDS_PER_RADIAN + 0.7
      duration.current = THREE.MathUtils.clamp(
        Math.max(walk.current.getLength() * WALK_SECONDS_PER_UNIT + 0.9, turning),
        1.4,
        MAX_WALK
      )
      // Through a door you look where you are going; across a room you do not.
      glance.current = Boolean(way?.apart)
    } else if (route && from.current.quaternion.angleTo(shot.quaternion) < REFRAME_TURN) {
      apexY.current = null
      duration.current = REFRAME_SECONDS
    } else if (route && Math.abs(from.current.position.y - shot.position.y) > DIVE_HEIGHT) {
      const high = from.current.position.y > shot.position.y
      // From above, what is in view is where the line of sight meets the
      // height of the other end; inside, something a few steps ahead.
      const focus = (position: THREE.Vector3, quaternion: THREE.Quaternion, above: boolean) => {
        const sight = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion)
        const drop = Math.abs(from.current.position.y - shot.position.y)
        const reach = above && sight.y < -0.2 ? drop / -sight.y : DIVE_FOCUS
        return sight.multiplyScalar(reach).add(position)
      }
      dive.current = {
        from: focus(from.current.position, from.current.quaternion, high),
        to: focus(shot.position, shot.quaternion, !high),
        down: high,
      }
      duration.current = DIVE_SECONDS
    }
    elapsed.current = -wait
    to.current = shot
    animating.current = true
    notify.current?.(true)
    invalidate()
  }, [shot, immediate, invalidate, aspect, intro, opening, holdIntro, route, onFoot, visit, scene])

  // Make sure the render loop is not left pinned open if we unmount mid-move.
  useEffect(
    () => () => {
      notify.current?.(false)
      walker.release()
    },
    []
  )

  useFrame((_, delta) => {
    const camera = cameraRef.current
    const target = to.current
    if (!camera || !target) return

    const step = Math.min(delta, MAX_DELTA)
    const pose = base.current

    if (animating.current) {
      elapsed.current += step
      const raw = THREE.MathUtils.clamp(elapsed.current / duration.current, 0, 1)
      const t = ease(raw)
      rigState.arrival = landing.current ? t : 1

      if (landing.current) {
        // Travel across while still high, then come straight down into the
        // shot: the control point sits directly above the destination.
        const p0 = from.current.position
        const p1 = target.position
        const control = scratchMid.current.set(
          p1.x,
          p1.y + (p0.y - p1.y) * 0.6,
          p1.z
        )
        const inv = 1 - t
        pose.position
          .copy(p0)
          .multiplyScalar(inv * inv)
          .addScaledVector(control, 2 * inv * t)
          .addScaledVector(p1, t * t)
      } else if (walk.current) {
        walk.current.getPointAt(t, pose.position)
      } else if (dive.current) {
        // Over the walls first and then down, or up first and then away.
        const p0 = from.current.position
        const p1 = target.position
        const { down } = dive.current
        const inside = down ? p1 : p0
        const control = scratchMid.current.set(
          inside.x,
          inside.y + Math.abs(p0.y - p1.y) * 0.6,
          inside.z
        )
        const inv = 1 - t
        pose.position
          .copy(p0)
          .multiplyScalar(inv * inv)
          .addScaledVector(control, 2 * inv * t)
          .addScaledVector(p1, t * t)
      } else if (apexY.current !== null) {
        const p0 = from.current.position
        const p1 = target.position
        // A quadratic Bezier peaks at (P0 + 2C + P1) / 4, so solve for the
        // control point that makes the curve actually reach apexY.
        const control = scratchMid.current.set(
          (p0.x + p1.x) / 2,
          (4 * apexY.current - p0.y - p1.y) / 2,
          (p0.z + p1.z) / 2
        )

        const inv = 1 - t
        scratchPos.current
          .copy(p0)
          .multiplyScalar(inv * inv)
          .addScaledVector(control, 2 * inv * t)
          .addScaledVector(p1, t * t)
        pose.position.copy(scratchPos.current)
      } else {
        pose.position.lerpVectors(from.current.position, target.position, t)
      }

      if (landing.current) {
        const look = introLook.current
        const focus = scratchMid.current.lerpVectors(look.from, look.to, t)
        // Screen-up turns from the shot's heading (top-down, like the map)
        // to the sky as the camera levels out.
        const up = scratchUp.current.lerpVectors(look.facing, WORLD_UP, t).normalize()
        pose.quaternion.setFromRotationMatrix(
          scratchLook.current.lookAt(pose.position, focus, up)
        )
        // Hand over to the authored orientation for the last stretch, so any
        // roll or off-centre framing in the shot is landed exactly.
        const settle = THREE.MathUtils.smoothstep(raw, 0.7, 1)
        pose.quaternion.slerp(target.quaternion, settle)
      } else if (dive.current) {
        const focus = scratchMid.current.lerpVectors(dive.current.from, dive.current.to, t)
        pose.quaternion.setFromRotationMatrix(
          scratchLook.current.lookAt(pose.position, focus, WORLD_UP)
        )
        // An interrupted move may start with the head tilted: ease out of that.
        const { quaternion } = from.current
        pose.quaternion.slerp(quaternion, 1 - THREE.MathUtils.smoothstep(raw, 0, 0.3))
        pose.quaternion.slerp(target.quaternion, THREE.MathUtils.smoothstep(raw, 0.7, 1))
      } else {
        const { from: start, by } = turn.current
        let heading = start.heading + by.heading * t
        let tilt = start.tilt + by.tilt * t
        if (walk.current && glance.current) {
          const ahead = walk.current.getPointAt(Math.min(1, t + 0.12), scratchMid.current)
          const behind = walk.current.getPointAt(Math.max(0, Math.min(1, t + 0.12) - 0.12), scratchPos.current)
          ahead.sub(behind)
          const amount =
            THREE.MathUtils.smootherstep(t, 0, 0.35) * (1 - THREE.MathUtils.smootherstep(t, 0.5, 0.95))
          heading += wrap(Math.atan2(-ahead.x, -ahead.z) - heading) * amount
          tilt *= 1 - amount
        }
        pose.quaternion.setFromEuler(_angles.set(tilt, heading, start.roll + by.roll * t, 'YXZ'))
      }
      pose.fov = from.current.fov + (target.fov - from.current.fov) * t

      if (raw >= 1) {
        // Land exactly on the shot rather than wherever easing left us.
        pose.position.copy(target.position)
        pose.quaternion.copy(target.quaternion)
        pose.fov = target.fov
        animating.current = false
        landing.current = false
        notify.current?.(false)
      }
    }

    if (!animating.current && foot.current.onFoot && foot.current.room) {
      if (!walker.isOn()) walker.take(pose, foot.current.room, aspect)
      if (walker.step(step)) invalidate()
      walker.write(pose)
    }

    // Compose for the part of the canvas the page leaves in view: a camera with
    // that shape, whose picture simply carries on below it. The canvas itself
    // never changes size, so nothing is reallocated or stretched on the way.
    const visible = Math.min(rigState.stage || canvasHeight, canvasHeight)
    if (composed.current === 0 || reducedMotion()) composed.current = visible
    composed.current = THREE.MathUtils.damp(composed.current, visible, STAGE_DAMPING, step)
    if (Math.abs(composed.current - visible) < 0.5) composed.current = visible
    else invalidate()
    const fov = fovForAspect(pose.fov, canvasWidth / composed.current)
    const { view } = camera
    if (
      camera.fov !== fov ||
      !view ||
      view.fullHeight !== composed.current ||
      view.fullWidth !== canvasWidth ||
      view.height !== canvasHeight
    ) {
      camera.fov = fov
      // Sets the aspect ratio and updates the projection as well.
      camera.setViewOffset(canvasWidth, composed.current, 0, 0, canvasWidth, canvasHeight)
    }

    // Ease the drift towards the scroll position. Keep asking for frames
    // until it arrives: the loop idles on demand otherwise.
    // Not on foot: it would push one through the furniture.
    const drifted = foot.current.onFoot ? 0 : driftTarget.current
    drift.current = THREE.MathUtils.damp(drift.current, drifted, DRIFT_DAMPING, step)
    if (Math.abs(drift.current - drifted) < 1e-4) {
      drift.current = drifted
    } else {
      invalidate()
    }

    // Apply the drift: orbit about the world up axis through the point the
    // camera is looking at, closing in slightly as it goes.
    const amount = drift.current
    const distance = pivotDistance.current
    const pivot = scratchPivot.current
      .set(0, 0, -distance)
      .applyQuaternion(pose.quaternion)
      .add(pose.position)
    const yaw = scratchYaw.current.setFromAxisAngle(WORLD_UP, amount * DRIFT_YAW)
    camera.position
      .copy(pose.position)
      .sub(pivot)
      .multiplyScalar(1 - amount * DRIFT_DOLLY)
      .applyQuaternion(yaw)
      .add(pivot)
    camera.quaternion.copy(yaw).multiply(pose.quaternion)
  })

  return (
    <PerspectiveCamera ref={cameraRef} makeDefault manual fov={45} near={0.1} far={100} />
  )
}
