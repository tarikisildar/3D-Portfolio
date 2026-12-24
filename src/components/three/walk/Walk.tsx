'use client'

import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { Chapter } from '@/data/chapters'
import type { ApartmentView } from '../apartment/apartmentView'
import { hoverStore } from '../apartment/hoverStore'
import { tour, useTour } from '../apartment/tour'
import { OVERLAY_LAYER } from '../apartment/wallSwitch'
import { useArrival } from '../arrival/arrival'
import { reducedMotion } from '../motion'
import { rigState } from '../rigState'
import type { Spot } from './ground'
import { reach } from './reach'
import { walker, type Move } from './walker'

/**
 * On foot in the flat: keys, drags and clicks on the floor become movement,
 * and a ring on the floor shows where a click would lead.
 *
 * Listens only while somebody is in there, so everywhere else the arrow keys
 * and the space bar belong to the page.
 */

/** By their place on the keyboard: W, A, S and D are elsewhere on a French one. E uses what is in front; see LookRound.tsx. */
const KEYS: Record<string, Move> = {
  KeyW: 'ahead',
  KeyS: 'back',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'ahead',
  ArrowDown: 'back',
  ArrowLeft: 'turnLeft',
  ArrowRight: 'turnRight',
}
/** Pixels a pointer may wander before a click becomes a drag. */
const DRAG_SLOP = 7
/** Seconds a turn carries on for once it is let go. */
const CARRY = 0.16
/** A ring around one's own feet says nothing. */
const TOO_NEAR = 0.45
/** The rug is what lies highest on the floor. */
const RING_HEIGHT = 0.035

export type Floor = {
  /** The pointer is over the room and not over anything that can be used; null when it is not. */
  hover: (e: MouseEvent | null) => void
  /** A click that hit nothing else. */
  click: (e: MouseEvent) => void
}

type Props = {
  view: ApartmentView
  chapter: Chapter
  floor: React.RefObject<Floor | null>
  /** Told when a drag ended, whose click is not one. */
  dragged: React.RefObject<number>
}

export function Walk({ view, chapter, floor, dragged }: Props) {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const { inside, asked } = useTour()
  const { phase } = useArrival()
  const [surveyed, setSurveyed] = useState(false)
  const plan = chapter.baked?.plan
  const offered = Boolean(chapter.baked?.looks)

  // -------------------------------------------------------------- the floor
  // A tenth of a second's work, so it waits for a quiet moment, or for the
  // first visitor who is in more of a hurry.
  useEffect(() => {
    if (!plan || !offered || phase !== 'done') return
    const measure = () => {
      if (walker.getGround()) return
      walker.setGround(view.survey(plan, tour.get().stops))
      setSurveyed(true)
    }
    if (inside || asked) measure()
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(measure, { timeout: 4000 })
      return () => cancelIdleCallback(id)
    }
    const id = setTimeout(measure, 1500)
    return () => clearTimeout(id)
  }, [view, plan, offered, phase, inside, asked])
  useEffect(() => () => walker.setGround(null), [view])

  // A link to a place that has no name, which anybody can have typed.
  useEffect(() => {
    if (!asked || typeof asked === 'string' || !surveyed) return
    const spot = walker.getGround()?.nearest(asked, 1.5)
    if (spot) tour.stand({ ...asked, ...spot })
    else tour.ask(null)
  }, [asked, surveyed])

  useEffect(() => walker.onStart(() => tour.walkOff()), [])

  // --------------------------------------------------------------- the ring
  const ring = useRef<THREE.Group>(null)
  const aim = useRef<Spot | null>(null)
  const materials = useMemo(() => {
    const paint = (color: string, opacity: number) =>
      new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
    return { dark: paint('#14181c', 0.35), light: paint('#fbf5ea', 0.92), dot: paint('#fbf5ea', 0.92) }
  }, [])
  useEffect(() => () => Object.values(materials).forEach((material) => material.dispose()), [materials])
  useEffect(() => {
    camera.layers.enable(OVERLAY_LAYER)
    ring.current?.traverse((object) => object.layers.set(OVERLAY_LAYER))
  }, [camera])

  useImperativeHandle(floor, () => {
    const ray = new THREE.Raycaster()
    const eye = new THREE.Vector3()
    const ahead = new THREE.Vector3()
    const find = (e: MouseEvent): Spot | null => {
      const ground = walker.getGround()
      if (!inside || !ground || !walker.isOn()) return null
      const box = gl.domElement.getBoundingClientRect()
      const point = new THREE.Vector2(
        ((e.clientX - box.left) / box.width) * 2 - 1,
        1 - ((e.clientY - box.top) / box.height) * 2
      )
      ray.setFromCamera(point, camera)
      const toRoom = view.uniforms.uRoomInverse.value
      eye.copy(ray.ray.origin).applyMatrix4(toRoom)
      ahead.copy(ray.ray.direction).transformDirection(toRoom)
      const spot = ground.pick(eye, ahead)
      const { x, z } = walker.where()
      return spot && Math.hypot(spot.x - x, spot.z - z) > TOO_NEAR ? spot : null
    }
    return {
      hover(e) {
        const next = e && find(e)
        if (!next && !aim.current) return
        aim.current = next
        invalidate()
      },
      click(e) {
        const spot = find(e)
        if (!spot || !walker.goTo(spot)) return
        aim.current = null
        invalidate()
      },
    }
  }, [inside, view, gl, camera, invalidate])

  useFrame(({ clock }) => {
    const { current } = ring
    if (!current) return
    const goal = inside ? walker.goal() : null
    const spot = goal ?? (inside ? aim.current : null)
    current.visible = Boolean(spot)
    if (!spot) return
    current.position.set(spot.x, RING_HEIGHT, spot.z)
    // Under way frames are drawn anyway, so it may breathe.
    current.scale.setScalar(goal ? 0.86 + 0.08 * Math.sin(clock.elapsedTime * 6) : 1)
  })

  // --------------------------------------------------------- hands and keys
  useEffect(() => {
    if (!inside) return
    const canvas = gl.domElement
    let start: { id: number; x: number; y: number; dragging: boolean } | null = null
    let last = { x: 0, y: 0, time: 0 }
    let speed = 0

    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false }
      last = { x: e.clientX, y: e.clientY, time: e.timeStamp }
    }
    const onMove = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      // Let go where we could not hear it, such as outside the window.
      if (!e.buttons) return onUp(e)
      if (!start.dragging) {
        const mouse = e.pointerType === 'mouse'
        // Up and down is for the page, on a screen that is touched.
        if (Math.hypot(e.clientX - start.x, mouse ? e.clientY - start.y : 0) < DRAG_SLOP) return
        start.dragging = true
        speed = 0
        last = { x: e.clientX, y: e.clientY, time: e.timeStamp }
        canvas.setPointerCapture(e.pointerId)
        canvas.style.cursor = 'grabbing'
        hoverStore.set(null)
        floor.current?.hover(null)
        return
      }
      // The room follows the hand: one stage across turns it by what a stage shows.
      const lens = camera as THREE.PerspectiveCamera
      const across = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(lens.fov / 2)) * lens.aspect)
      const rate = across / canvas.clientWidth
      const dx = (e.clientX - last.x) * rate
      walker.look(-dx, e.pointerType === 'mouse' ? (e.clientY - last.y) * rate : 0)
      const dt = (e.timeStamp - last.time) / 1000
      if (dt > 0.004) speed += (dx / dt - speed) * Math.min(1, dt * 20)
      last = { x: e.clientX, y: e.clientY, time: e.timeStamp }
      invalidate()
    }
    const onUp = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      if (start.dragging) {
        canvas.style.cursor = ''
        if (!reducedMotion() && e.timeStamp - last.time < 80) {
          walker.look(-THREE.MathUtils.clamp(speed * CARRY, -0.5, 0.5), 0)
        }
        invalidate()
        // The click that follows belongs to the drag, not to a lamp under it.
        dragged.current = performance.now()
      }
      start = null
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return tour.leave()
      const using = e.code === 'KeyE'
      const move = KEYS[e.code]
      const typing = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')
      if ((!move && !using) || typing || e.metaKey || e.altKey || e.ctrlKey) return
      e.preventDefault()
      if (!move) {
        if (!e.repeat) reach.use()
        return
      }
      if (!walker.isOn()) return
      if (!e.repeat || reducedMotion()) walker.press(move)
      aim.current = null
      hoverStore.set(null)
      invalidate()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      const move = KEYS[e.code]
      if (move) walker.lift(move)
    }
    const letGo = () => walker.letGo()

    // Reading on is leaving, too.
    const from = window.scrollY
    const onScroll = () => {
      if (window.scrollY - from > rigState.stage * 0.4) tour.leave()
    }

    canvas.style.touchAction = 'pan-y'
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    // Until it is a drag the pointer is not captured, and may be let go over the page.
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', letGo)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      canvas.style.touchAction = ''
      canvas.style.cursor = ''
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', letGo)
      window.removeEventListener('scroll', onScroll)
      letGo()
      aim.current = null
      invalidate()
    }
  }, [inside, gl, camera, invalidate, floor, dragged])

  return (
    <group
      position={chapter.transform.position}
      scale={chapter.transform.scale}
      rotation={chapter.transform.rotation}
    >
      <group ref={ring} visible={false} rotation-x={-Math.PI / 2}>
        <mesh material={materials.dark} renderOrder={5}>
          <ringGeometry args={[0.135, 0.2, 48]} />
        </mesh>
        <mesh material={materials.light} renderOrder={6}>
          <ringGeometry args={[0.15, 0.182, 48]} />
        </mesh>
        <mesh material={materials.dot} renderOrder={6}>
          <circleGeometry args={[0.028, 20]} />
        </mesh>
      </group>
    </group>
  )
}
