'use client'

import { useEffect, useMemo, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { DEFAULT_CHAPTER_ID, type Chapter } from '@/data/chapters'
import type { ApartmentView, Target } from '../apartment/apartmentView'
import { onScreen } from '../apartment/picking'
import { tour, useTour } from '../apartment/tour'
import { brew } from '../brew/brewStore'
import { pageTypeOf } from '../pages'
import { useProcrastinate } from '../ProcrastinateContext'
import { rigState } from '../rigState'
import { reach } from './reach'
import { walker } from './walker'

/**
 * Looks round for whoever is on foot: what is near gets a frame, and what is
 * near and in front of them can be used with a key.
 */

/** Metres within which a thing gets a frame, and within which it can be used. */
const SEEN = 3.4
const REACH = 2.2
/** How far to the side something may be and still be in front of one, in radians. */
const ASIDE = 0.65
/** A step to the side weighs more than up or down, which one looks without thinking. */
const LEVEL = 0.3
const FAR = 0.12
/** How much better something else must be before it takes over. */
const LOYALTY = 0.03
/** Milliseconds between two looks round. */
const EVERY = 110
/** --bar-h: the bar covers the top of the stage. */
const BAR_HEIGHT = 52

type Thing = {
  key: string
  boxes: THREE.Box3[]
  /** On a wall: the way it looks into the room. */
  facing?: THREE.Vector3
  /** Radians by which it is preferred to its neighbours. */
  favour: number
  label: () => string
  use: (pan: number) => void
}

type Props = {
  view: ApartmentView
  chapter: Chapter
  /** False while something else has the stage. */
  active: boolean
  /** What to say of a target of the room, or nothing if it does nothing. */
  describe: (target: Target) => string
  activate: (target: Target, pan: number) => void
}

const eye = new THREE.Vector3()
const ahead = new THREE.Vector3()
const point = new THREE.Vector3()
const nearest = new THREE.Vector3()
const toWorld = new THREE.Matrix4()

export function LookRound({ view, chapter, active, describe, activate }: Props) {
  const router = useRouter()
  const page = pageTypeOf(usePathname())
  const { start } = useProcrastinate()
  const { inside } = useTour()
  const invalidate = useThree((s) => s.invalidate)

  const things = useMemo<Thing[]>(() => {
    const own = view.targets.map((target) => ({
      key: target.key,
      boxes: target.boxes,
      facing: target.facing,
      favour: 0,
      label: () => describe(target),
      use: (pan: number) => activate(target, pan),
    }))
    const others = (chapter.baked?.things ?? []).map(({ does, label, box: [x0, y0, z0, x1, y1, z1] }) => ({
      key: `to:${does}`,
      boxes: [new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1))],
      favour: does === 'brew' ? 0.25 : 0,
      label: () => label,
      use: () => {
        if (does === 'brew') void brew.start()
        else if (does === 'procrastinate') start('walk_key', 'room_walk')
        // Already on that page: all that is left is its view.
        else if (does === page) tour.leave()
        else router.push(chapter.id === DEFAULT_CHAPTER_ID ? `/${does}` : `/${does}?era=${chapter.id}`)
      },
    }))
    return [...own, ...others]
  }, [view, chapter, describe, activate, page, router, start])

  const last = useRef({ time: 0, near: [] as { thing: Thing; box: THREE.Box3 }[] })
  useEffect(() => {
    last.current.time = 0
    invalidate()
  }, [things, inside, active, invalidate])
  useEffect(() => () => reach.set(null), [])

  useFrame(({ camera, size }) => {
    if (!inside || !active || !walker.isOn()) {
      last.current = { time: 0, near: [] }
      reach.set(null)
      return
    }
    camera.updateMatrixWorld()
    toWorld.copy(view.uniforms.uRoomInverse.value).invert()

    const now = performance.now()
    if (now - last.current.time >= EVERY) look(now, camera, size)
    // Standing still is when it matters most, so look once more after the last step.
    else window.setTimeout(invalidate, EVERY)

    for (const { thing, box } of last.current.near) {
      const area = onScreen(box, toWorld, camera, size)
      if (!area) continue
      const width = Math.max(area.x1 - area.x0 + 10, 26)
      const height = Math.max(area.y1 - area.y0 + 10, 26)
      reach.frames.set(thing.key, {
        x: (area.x0 + area.x1 - width) / 2,
        y: (area.y0 + area.y1 - height) / 2,
        width,
        height,
      })
    }
    reach.paint?.()
  })

  function look(now: number, camera: THREE.Camera, size: { width: number; height: number }) {
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(view.uniforms.uRoomInverse.value)
    camera.getWorldDirection(ahead).transformDirection(view.uniforms.uRoomInverse.value)
    const heading = Math.atan2(ahead.x, -ahead.z)
    const tilt = Math.asin(THREE.MathUtils.clamp(ahead.y, -1, 1))
    const before = reach.get().focus?.key

    const near: { thing: Thing; box: THREE.Box3 }[] = []
    let best: { thing: Thing; score: number; pan: number } | null = null
    for (const thing of things) {
      if (!thing.label()) continue
      let box = thing.boxes[0]
      let distance = Infinity
      for (const candidate of thing.boxes) {
        const far = candidate.distanceToPoint(eye)
        if (far < distance) {
          distance = far
          box = candidate
        }
      }
      if (distance > SEEN) continue
      box.getCenter(point)
      const across = Math.hypot(point.x - eye.x, point.z - eye.z)
      const bearing = Math.atan2(point.x - eye.x, eye.z - point.z) - heading
      const aside = Math.atan2(Math.sin(bearing), Math.cos(bearing))
      if (Math.abs(aside) > 1.2) continue

      // Not through a wall, and a switch only from the side it is on.
      if (thing.facing) {
        nearest.copy(eye).sub(point)
        if (nearest.dot(thing.facing) < 0.1 * nearest.length()) continue
        if (view.isHidden(eye, nearest.copy(point).addScaledVector(thing.facing, 0.03))) continue
      } else if (view.isBlocked(eye, nearest.copy(point))) continue

      const area = onScreen(box, toWorld, camera, size)
      if (area) {
        const x = (area.x0 + area.x1) / 2
        const y = (area.y0 + area.y1) / 2
        const seen = x > 12 && x < size.width - 12 && y > BAR_HEIGHT + 8 && y < rigState.stage - 24
        // Something this close fills the picture; a frame around it says nothing.
        if (seen && area.x1 - area.x0 < size.width * 0.6) near.push({ thing, box })
      }
      if (distance > REACH || Math.abs(aside) > ASIDE) continue
      const rise = Math.atan2(point.y - eye.y, across) - tilt
      const score =
        Math.abs(aside) + LEVEL * Math.abs(rise) + FAR * distance - thing.favour - (thing.key === before ? LOYALTY : 0)
      if (!best || score < best.score) best = { thing, score, pan: THREE.MathUtils.clamp(aside / ASIDE, -1, 1) }
    }

    last.current = { time: now, near }
    const chosen = best
    reach.set(
      {
        marks: near.map(({ thing }) => thing.key),
        focus: chosen && { key: chosen.thing.key, label: chosen.thing.label() },
      },
      chosen &&
        (() => {
          chosen.thing.use(chosen.pan)
          // What it says may have changed with it.
          last.current.time = 0
          invalidate()
        }),
      near
        .filter(({ thing }) => thing.key.startsWith('to:'))
        .map(({ thing }) => ({ key: thing.key, label: thing.label(), use: () => thing.use(0) }))
    )
  }

  return null
}
