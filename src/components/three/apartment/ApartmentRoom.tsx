'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { Chapter } from '@/data/chapters'
import { play, preload } from '@/utils/roomAudio'
import { ApartmentView, type Target } from './apartmentView'
import { LightRig } from './lightRig'
import type { Lightmaps } from './lightmaps'
import { DARK_FROM, isLampOn, lightStore } from './lightStore'
import { AIR, weather } from './weather'
import { pick, usable, type Pick } from './picking'
import { labelOf, roomObject, roomObjects, type Motion } from './roomObjects'
import { hoverStore } from './hoverStore'
import { markStore } from './markStore'
import { visit } from './visit'
import { whenStageSettles } from '../stageStatus'
import { rigState } from '../rigState'
import { arrival } from '../arrival/arrival'
import { reducedMotion } from '../motion'
import { tour, useTour } from './tour'
import { music } from './flatObjects'

/**
 * A room lit by baked light: the renderer for chapters with `baked` set.
 *
 * This component is only the wiring. LightRig decides how bright everything
 * is, Lightmaps adds the light up, ApartmentView shows it, and all three are
 * stepped from one useFrame that asks for another frame only while something
 * is still changing.
 */

/** Longest time step, so waking from idle does not skip an animation. */
const MAX_DELTA = 1 / 20
/** On arrival: when the first lamp comes on, and how long until the next. */
const FIRST_LAMP = 0.45
const NEXT_LAMP = 0.14
/** Milliseconds a finished room waits for its light before it is shown without. */
const LIGHT_PATIENCE = 8000
/** How long snow or rain keeps falling after the last movement, in seconds. */
const FALL_SECONDS = 14

/** How far the view turns to either side of a viewpoint, and up and down. */
const LOOK_YAW = THREE.MathUtils.degToRad(60)
const LOOK_PITCH = THREE.MathUtils.degToRad(12)
/** Seconds a turn carries on for once it is let go. */
const LOOK_CARRY = 0.22
/** Milliseconds that frames stay around what can be used at a new viewpoint. */
const MARKS_FOR = 2400
/** --bar-h: the bar covers the top of the stage. */
const BAR_HEIGHT = 52
/** Pixels a pointer may wander before a click becomes a drag. */
const DRAG_SLOP = 7

type Props = {
  room: THREE.Group
  maps: Lightmaps
  chapter: Chapter
  /** The room has light in it and can be shown. */
  onLit: () => void
  /** Pointer input is wanted: not travelling, not watching a video. */
  interactive: boolean
}

export function ApartmentRoom({ room, maps, chapter, onLit, interactive }: Props) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const get = useThree((s) => s.get)
  const extras = useRef<THREE.Group>(null)
  const [stage, setStage] = useState<{ view: ApartmentView; rig: LightRig } | null>(null)

  const lit = useRef(onLit)
  lit.current = onLit
  const live = useRef(interactive)
  live.current = interactive

  // Animation bookkeeping, all in refs: none of it is React's business.
  const motions = useRef(new Map<string, Moving>())
  const lastCapture = useRef(0)
  const fallLeft = useRef(0)
  /** When the last drag ended. */
  const dragged = useRef(-1000)
  const lastEye = useRef(new THREE.Vector3())
  /** The stage's own colour, as Scene3D set it. */
  const paper = useMemo(() => new THREE.Color('#ede4d6'), [])

  useEffect(() => {
    const holder = extras.current
    if (!holder) return
    let cancelled = false
    maps.attach(gl)

    const view = new ApartmentView(gl, room, holder, maps, chapter.baked)
    const rig = new LightRig(maps, invalidate)
    if (arrival.hasPlan() && !reducedMotion()) rig.stagger(FIRST_LAMP, NEXT_LAMP)

    // The light it takes to show the room, then the rest of this hour's lamps,
    // then everything else.
    void (async () => {
      await Promise.race([rig.request(LightRig.first(maps, lightStore.get())), wait(LIGHT_PATIENCE)])
      if (cancelled) return
      // Compile while the plan is still being looked at, not in the middle of
      // the first movement.
      const world = get()
      await gl.compileAsync(world.scene, world.camera).catch(() => {})
      await arrival.ready()
      if (cancelled) return
      setStage({ view, rig })
      lit.current()
      invalidate()
      await rig.request(LightRig.needed(maps, lightStore.get()))
      await whenStageSettles({ startWithin: 300 })
      await idle()
      if (maps.coarse) {
        await maps.sharpen()
        rig.recompose()
        invalidate()
      }
      for (const id of maps.groups.keys()) {
        if (cancelled) return
        // Phones only download; decoding waits until a lamp is switched on.
        await (maps.small ? maps.fetch([id]) : maps.load(id)).catch(() => {})
        await idle()
      }
      // What failed on a bad connection may work on a better one.
      for (let pause = 5000; pause < 60_000 && !cancelled; pause *= 2) {
        const missing = LightRig.needed(maps, lightStore.get()).filter((id) => !maps.isLoaded(id))
        if (!missing.length) return
        await wait(pause)
        if (!cancelled) await rig.request(missing)
      }
    })()

    const canvas = gl.domElement
    // three has already rebuilt its own state by the time this runs.
    const onRestored = () => {
      maps.forgetTextures()
      rig.restart()
      view.restart()
      void rig.request(LightRig.needed(maps, lightStore.get())).then(() => invalidate())
    }
    canvas.addEventListener('webglcontextrestored', onRestored)

    return () => {
      cancelled = true
      canvas.removeEventListener('webglcontextrestored', onRestored)
      setStage(null)
      hoverStore.set(null)
      lightStore.setDark(false)
      view.dispose()
    }
  }, [gl, get, room, maps, chapter, invalidate])

  // The page behind the room follows the light too; hand it back on leaving.
  useEffect(() => {
    const background = scene.background
    if (!(background instanceof THREE.Color)) return
    const original = background.clone()
    paper.copy(original)
    return () => {
      background.copy(original)
    }
  }, [scene, paper])

  useEffect(() => {
    if (!chapter.baked?.weather) return
    void weather.refresh()
    return weather.subscribe(() => invalidate())
  }, [chapter, invalidate])
  // Anything the visitor changes, and each new minute, is worth one frame.
  useEffect(() => lightStore.subscribe(() => invalidate()), [invalidate])
  useEffect(() => {
    const stops = [...roomObjects()].map((object) => object.subscribe?.(() => invalidate()))
    return () => stops.forEach((stop) => stop?.())
  }, [invalidate])
  useEffect(() => {
    let timer: number
    const next = () => {
      timer = window.setTimeout(
        () => {
          lightStore.tick()
          if (!document.hidden && chapter.baked?.weather) void weather.refresh()
          next()
        },
        60_000 - (Date.now() % 60_000) + 50
      )
    }
    lightStore.tick()
    next()
    return () => window.clearTimeout(timer)
  }, [chapter])

  // ------------------------------------------------------------- pointer
  useEffect(() => {
    if (!stage) return
    const { view } = stage
    const canvas = gl.domElement
    let current: Pick | null = null

    const at = (e: MouseEvent) => {
      if (!live.current) return null
      const rect = canvas.getBoundingClientRect()
      return pick(
        view,
        camera,
        { width: rect.width, height: rect.height },
        e.clientX - rect.left,
        e.clientY - rect.top,
        (t) => t.kind === 'lamp' || Boolean(roomObject(t.id))
      )
    }
    const describe = (p: Pick) => {
      if (p.target.kind === 'lamp') {
        const state = lightStore.get()
        const label = state.lamps.find((l) => l.id === p.target.id)?.label ?? p.target.id
        return `${label}: turn ${isLampOn(state, p.target.id) ? 'off' : 'on'}`
      }
      const object = roomObject(p.target.id)
      return object ? labelOf(object) : ''
    }
    const show = (p: Pick | null) => {
      if (p && p.target.key !== current?.target.key) {
        if (p.target.kind === 'lamp') {
          const sound = chapter.baked?.lamps[p.target.id]?.sound ?? 'rocker'
          preload(`lamp-${sound}-on`, `lamp-${sound}-off`)
        } else roomObject(p.target.id)?.onApproach?.()
      }
      current = p
      canvas.style.cursor = p ? 'pointer' : ''
      hoverStore.set(p ? { label: describe(p), x: p.x, y: p.top } : null)
    }

    let queued = 0
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons || queued) return
      queued = requestAnimationFrame(() => {
        queued = 0
        show(at(e))
      })
    }
    const onLeave = () => show(null)
    let hide = 0
    const onClick = (e: MouseEvent) => {
      if (performance.now() - dragged.current < 80) return
      const p = at(e)
      if (!p) return
      const rect = canvas.getBoundingClientRect()
      const pan = ((e.clientX - rect.left) / rect.width) * 2 - 1
      if (p.target.kind === 'lamp') switchLamp(chapter, p.target.id, pan)
      else {
        const object = roomObject(p.target.id)
        const node = p.target.node
        if (object && node) {
          object.onActivate({
            node,
            pan,
            move: (motion) => {
              if (reducedMotion()) return
              motions.current.set(p.target.id, { node, motion, t: 0, target: p.target })
              invalidate()
            },
            effect: (effect, pane) => {
              if (reducedMotion()) return
              view.effects.play(effect, p.target.id, p.target.bounds, pane)
              invalidate()
            },
          })
          invalidate()
        }
      }
      show(p)
      // A finger never leaves; take its label away after a moment.
      window.clearTimeout(hide)
      if ((e as PointerEvent).pointerType !== 'mouse') hide = window.setTimeout(() => show(null), 1600)
    }

    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerleave', onLeave)
    canvas.addEventListener('click', onClick)
    return () => {
      cancelAnimationFrame(queued)
      window.clearTimeout(hide)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('click', onClick)
      canvas.style.cursor = ''
      hoverStore.set(null)
    }
  }, [stage, gl, camera, chapter, invalidate])

  // Looking around from a viewpoint: drag to turn your head, and it stays where
  // you leave it. Vertical swipes still scroll the page.
  const { stop } = useTour()
  useEffect(() => {
    if (!stop || !stage) return
    const canvas = gl.domElement
    const look = rigState.look
    const { view } = stage
    let start: { id: number; x: number; y: number; yaw: number; pitch: number; dragging: boolean } | null = null
    let speed = 0
    let last = { x: 0, time: 0 }

    // Not measured before there has been a drag: by then the camera has arrived.
    let limits: { left: number; right: number } | null = null
    const findLimits = () => {
      if (limits) return limits
      const { uRoomInverse } = view.uniforms
      const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld).applyMatrix4(uRoomInverse.value)
      const ahead = camera.getWorldDirection(new THREE.Vector3()).transformDirection(uRoomInverse.value)
      ahead.applyAxisAngle(new THREE.Vector3(0, 1, 0), -look.yaw)
      return (limits = {
        left: view.turnLimit(eye, ahead, 1, LOOK_YAW),
        right: view.turnLimit(eye, ahead, -1, LOOK_YAW),
      })
    }
    /** Within what there is to see; `give` is how much it yields beyond that. */
    const hold = (yaw: number, give = 0) => {
      const { left, right } = findLimits()
      const inside = THREE.MathUtils.clamp(yaw, -right, left)
      return inside + (yaw - inside) * give
    }

    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch, dragging: false }
    }
    const onMove = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      // Let go where we could not hear it, such as outside the window.
      if (!e.buttons) return onUp(e)
      const dx = e.clientX - start.x
      const dy = e.clientY - start.y
      if (!start.dragging) {
        if (Math.abs(dx) < DRAG_SLOP) return
        start.dragging = true
        speed = 0
        last = { x: e.clientX, time: e.timeStamp }
        canvas.setPointerCapture(e.pointerId)
        canvas.style.cursor = 'grabbing'
        hoverStore.set(null)
      }
      // The room follows the hand: one stage across turns it by what a stage shows.
      const lens = camera as THREE.PerspectiveCamera
      const across = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(lens.fov / 2)) * lens.aspect)
      const rate = across / canvas.clientWidth
      look.yaw = hold(start.yaw + dx * rate, 0.2)
      if (e.pointerType === 'mouse') {
        look.pitch = THREE.MathUtils.clamp(start.pitch + dy * rate, -LOOK_PITCH, LOOK_PITCH)
      }
      const dt = (e.timeStamp - last.time) / 1000
      if (dt > 0.004) {
        speed += (((e.clientX - last.x) * rate) / dt - speed) * Math.min(1, dt * 20)
        last = { x: e.clientX, time: e.timeStamp }
      }
      invalidate()
    }
    const onUp = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      if (start.dragging) {
        canvas.style.cursor = ''
        // CameraRig eases towards this, which is all the inertia there is to it.
        const thrown = reducedMotion() || e.timeStamp - last.time > 80 ? 0 : speed * LOOK_CARRY
        look.yaw = hold(look.yaw + THREE.MathUtils.clamp(thrown, -0.5, 0.5))
        invalidate()
        // The click that follows belongs to the drag, not to a lamp under it.
        dragged.current = performance.now()
      }
      start = null
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return tour.leave()
      const side = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0
      const typing = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')
      if (!side || typing || e.metaKey || e.altKey || e.ctrlKey) return
      look.yaw = hold(look.yaw + side * 0.2)
      e.preventDefault()
      invalidate()
    }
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
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      canvas.style.touchAction = ''
      canvas.style.cursor = ''
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll)
      look.yaw = 0
      look.pitch = 0
      invalidate()
    }
  }, [stop, stage, gl, camera, invalidate])

  // Somebody is coming: the lamp of that place comes on for them after dark.
  useEffect(() => {
    lightStore.greet((stop && chapter.baked?.greets?.[stop]) || null)
    return () => lightStore.greet(null)
  }, [stop, chapter])

  // The first time at a viewpoint, what can be used there is framed for a moment.
  useEffect(() => {
    if (!stop || !stage || !interactive || visit.get(`seen-${stop}`)) return
    const canvas = gl.domElement
    let over = false
    let timer = 0
    const dismiss = () => {
      over = true
      window.clearTimeout(timer)
      markStore.set(null)
    }
    void whenStageSettles({ startWithin: 400 }).then(() => {
      if (over) return
      visit.set(`seen-${stop}`, 'yes')
      const size = { width: canvas.clientWidth, height: canvas.clientHeight }
      const room = { top: BAR_HEIGHT + 8, bottom: rigState.stage - 24 }
      markStore.set(usable(stage.view, camera, size, room, (t) => t.kind === 'lamp' || Boolean(roomObject(t.id))))
      timer = window.setTimeout(dismiss, MARKS_FOR)
    })
    canvas.addEventListener('pointerdown', dismiss)
    window.addEventListener('scroll', dismiss, { passive: true })
    return () => {
      dismiss()
      canvas.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('scroll', dismiss)
    }
  }, [stop, stage, interactive, gl, camera])

  // Once per visit, a lamp says that it can be switched.
  useEffect(() => {
    if (!stage || !interactive || visit.get('hint')) return
    const canvas = gl.domElement
    let over = false
    let timer = 0
    const dismiss = () => {
      over = true
      window.clearTimeout(timer)
      hoverStore.set(null)
    }
    void whenStageSettles({ startWithin: 1200, maxWait: 8000 }).then(() => {
      if (over) return
      timer = window.setTimeout(() => {
        const spot = hintSpot(stage.view, camera, canvas)
        if (!spot || window.scrollY > rigState.stage / 2) return
        visit.set('hint', 'shown')
        const verb = window.matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'
        const { label, ...at } = spot
        // Not everything that gives light is a lamp by name.
        const what = /lamp|light|lantern/i.test(label) ? 'a lamp to switch it' : `to switch the ${label}`
        hoverStore.set({ label: `${verb} ${what}`, ...at })
        timer = window.setTimeout(dismiss, 5200)
      }, 900)
    })
    canvas.addEventListener('pointerdown', dismiss)
    // A label that stays behind while the view moves on points at nothing.
    window.addEventListener('scroll', dismiss, { passive: true })
    const unsubscribe = tour.subscribe(dismiss)
    return () => {
      dismiss()
      canvas.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('scroll', dismiss)
      unsubscribe()
    }
  }, [stage, interactive, gl, camera])

  // The music belongs to the room: not over a video, not on the way elsewhere.
  useEffect(
    () => () => {
      music.stop()
      lightStore.stopDay()
    },
    []
  )
  useEffect(() => {
    if (!interactive) {
      music.stop()
      hoverStore.set(null)
      gl.domElement.style.cursor = ''
    }
  }, [interactive, gl])

  // --------------------------------------------------------------- frame
  useFrame((state, delta) => {
    if (!stage) return
    const { view, rig } = stage
    const dt = Math.min(delta, MAX_DELTA)
    const still = reducedMotion()

    // CameraRig mounted first, so the camera is already where it will be drawn.
    state.camera.updateMatrixWorld()
    const arriving = arrival.step(dt)
    const { rise } = rigState
    const inside = view.setCamera(state.camera, rigState.arrival, rise.height)
    // Eyes and reflections adapt to the room they are in.
    rig.room = view.roomAt(
      _eye.setFromMatrixPosition(state.camera.matrixWorld).applyMatrix4(view.uniforms.uRoomInverse.value)
    )
    if (rig.room >= 0) view.enter(rig.room)
    const outside = chapter.baked?.weather ? weather.get() : null
    const clearing = view.stepAir(AIR[outside?.kind ?? 'clear'], dt, still || inside < 0.01)
    rig.overcast = view.windows.uAir.value.x
    const moving = rig.update(dt, still, arriving ? rise.t : Infinity) || clearing
    view.wash(rise.wash, rig.night)
    view.sync(rig)
    _eye.setFromMatrixPosition(state.camera.matrixWorld).applyMatrix4(view.uniforms.uRoomInverse.value)
    state.camera.getWorldDirection(_facing).transformDirection(view.uniforms.uRoomInverse.value)
    // Straight down there is no heading; the cone is hidden up there anyway.
    if (Math.hypot(_facing.x, _facing.z) > 0.05)
      tour.report({
        x: _eye.x,
        z: _eye.z,
        heading: THREE.MathUtils.radToDeg(Math.atan2(_facing.x, -_facing.z)),
        overhead: _eye.y > 3,
      })

    if (scene.background instanceof THREE.Color) view.drawPaper(scene.background, paper, rig.night)
    lightStore.setDark(rig.night > (lightStore.get().dark ? 0.5 : DARK_FROM))

    // Reflections follow a change of light closely where that is cheap, and
    // in any case once it has settled.
    const now = performance.now()
    if (!moving || now - lastCapture.current > (maps.small ? 400 : 110)) {
      view.capture(rig)
      lastCapture.current = now
    }

    let more = moving || arriving
    if (stepMotions(motions.current, dt)) more = true
    if (view.effects.step(dt, state.camera, 1 - rig.night)) more = true

    // The stage stays put while the page scrolls over it: once it is covered,
    // or the thing that moves is out of view, there is nothing to draw.
    const watched = window.scrollY < rigState.stage - BAR_HEIGHT
    const windowInView = view.seesWindow(state.camera)

    for (const target of view.targets) {
      const object = target.kind === 'object' && target.node ? roomObject(target.id) : undefined
      if (!object?.pulse || !target.node || motions.current.has(target.id)) continue
      const active = !still && watched && view.sees(target) && object.isActive?.()
      const swell = active ? object.pulse() : 0
      pulseNode(target.node, target.pivot, swell)
      if (target.id === 'boombox') view.pulse.value = swell
      if (active) more = true
    }

    // Snow and rain fall while you are looking and a little longer. Then they
    // thin out, and only after that does the clock stop: a window nobody is
    // watching should not keep a laptop fan busy.
    const { uAir, uFall } = view.windows
    if (uAir.value.y + uAir.value.z > 0 && inside > 0.5 && !still && watched && windowInView) {
      const eye = _eye.setFromMatrixPosition(state.camera.matrixWorld)
      if (eye.distanceToSquared(lastEye.current) > 1e-6) {
        fallLeft.current = maps.small ? FALL_SECONDS / 2 : FALL_SECONDS
        lastEye.current.copy(eye)
      }
      if (fallLeft.current > 0) {
        fallLeft.current = Math.max(0, fallLeft.current - dt)
        uFall.value = Math.min(uFall.value + dt / 1.2, fallLeft.current / 3, 1)
        view.uniforms.uTime.value += dt
        more = true
      }
    } else uFall.value = 0

    if (more) invalidate()
    else maps.trim(maps.small ? 4 : 8)
  })

  return (
    <group
      ref={extras}
      position={chapter.transform.position}
      scale={chapter.transform.scale}
      rotation={chapter.transform.rotation}
    />
  )
}

const _eye = new THREE.Vector3()
const _facing = new THREE.Vector3()

const HINT_WIDTH = 160

/** Whether a label over this area would hide a section marker, or lie under the sheet's own cells. */
function coversMarker(x0: number, y0: number, canvas: HTMLCanvasElement) {
  const stage = canvas.getBoundingClientRect()
  return [...document.querySelectorAll('.hotspot, .sheet__block, .sheet__north, [data-dock]')].some((marker) => {
    const r = marker.getBoundingClientRect()
    return (
      r.left - stage.left < x0 + HINT_WIDTH + 8 &&
      r.right - stage.left > x0 - 8 &&
      r.top - stage.top < y0 + 30 &&
      r.bottom - stage.top > y0 - 4
    )
  })
}

/**
 * Where to hang the hint: on the lamp that shows best, burning before dark
 * and big before small, above it or else beside it.
 */
function hintSpot(view: ApartmentView, camera: THREE.Camera, canvas: HTMLCanvasElement) {
  const size = { width: canvas.clientWidth, height: canvas.clientHeight }
  const toWorld = _toWorld.copy(view.uniforms.uRoomInverse.value).invert()
  const project = (v: THREE.Vector3) => {
    v.applyMatrix4(toWorld).project(camera)
    return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height, ahead: v.z < 1 }
  }
  const { lamps } = lightStore.get()
  const found = []
  for (const target of view.targets) {
    if (target.kind !== 'lamp') continue
    const { bounds } = target
    const middle = project(bounds.getCenter(_hook))
    const top = project(bounds.getCenter(_hook).setY(bounds.max.y))
    const foot = project(bounds.getCenter(_hook).setY(bounds.min.y))
    if (!middle.ahead) continue
    const { x, y } = middle
    if (x < 40 || x > size.width - 40 || y < BAR_HEIGHT + 40 || y > rigState.stage - 70) continue
    if (!pick(view, camera, size, x, y, (t) => t === target)) continue
    const lamp = lamps.find(({ id }) => id === target.id)
    const lit = Boolean(lamp && isLampOn(lightStore.get(), lamp.id))
    found.push({ label: lamp?.label ?? 'lamp', x, y, top: top.y, tall: foot.y - top.y, half: (foot.y - top.y) * 0.12, lit })
  }
  found.sort((a, b) => Number(b.lit) - Number(a.lit) || b.tall - a.tall)
  // A label on a lamp nobody can make out explains nothing; the next view may
  // have a better one.
  for (const { label, x, y, top, half } of found.slice(0, 2)) {
    const above = Math.max(top, BAR_HEIGHT + 40)
    const left = x - HINT_WIDTH / 2
    if (left > 12 && left + HINT_WIDTH < size.width - 12 && !coversMarker(left, above - 38, canvas)) {
      return { label, x, y: above }
    }
    const beside = x + half
    if (beside + HINT_WIDTH + 24 < size.width && !coversMarker(beside + 12, y - 15, canvas)) {
      return { label, x: beside, y, beside: true }
    }
  }
  return null
}

/** Used by the click in the room and by the switch panel. */
export function switchLamp(chapter: Chapter, id: string, pan = 0) {
  const on = lightStore.toggleLamp(id)
  play(`lamp-${chapter.baked?.lamps[id]?.sound ?? 'rocker'}-${on ? 'on' : 'off'}`, { pan })
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const idle = () =>
  new Promise<void>((resolve) => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout: 1500 })
    else setTimeout(resolve, 120)
  })

// ----------------------------------------------------------- small movements

type Rest = { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }
const restOf = (node: THREE.Object3D): Rest => {
  const known = node.userData.rest as Rest | undefined
  if (known) return known
  const rest = {
    position: node.position.clone(),
    quaternion: node.quaternion.clone(),
    scale: node.scale.clone(),
  }
  node.userData.rest = rest
  return rest
}

type Moving = { node: THREE.Object3D; motion: Motion; t: number; target: Target }
const MOTION_SECONDS: Record<Motion, number> = { hop: 0.5, shake: 2.5, simmer: 3, sway: 1.8, swing: 2.6, spin: 7 }
const _turn = new THREE.Quaternion()
const _z = new THREE.Vector3(0, 0, 1)
const _x = new THREE.Vector3(1, 0, 0)
const _hook = new THREE.Vector3()
const _toWorld = new THREE.Matrix4()

/** Pose a node relative to where it stands: lifted, slid, leaned and scaled. */
function pose(
  node: THREE.Object3D,
  pivot: THREE.Vector3,
  lift: number,
  slide: number,
  lean: number,
  scale: number,
  axis = _z
) {
  const rest = restOf(node)
  _turn.setFromAxisAngle(axis, lean)
  node.quaternion.copy(_turn).multiply(rest.quaternion)
  node.scale.copy(rest.scale).multiplyScalar(scale)
  node.position.copy(rest.position).sub(pivot).multiplyScalar(scale).applyQuaternion(_turn).add(pivot)
  node.position.x += slide
  node.position.y += lift
  node.updateMatrix()
  node.matrixWorldNeedsUpdate = true
}

function stepMotions(running: Map<string, Moving>, dt: number) {
  for (const [id, m] of running) {
    m.t = Math.min(1, m.t + dt / MOTION_SECONDS[m.motion])
    const { node, t } = m
    const { pivot, bounds } = m.target
    const hangs = roomObject(id)?.hangsFrom
    // In another room the same thing may hang, or sit, somewhere else.
    const there = hangs && bounds.distanceToPoint(_hook.set(...hangs)) < 0.3
    const hook = there ? _hook : bounds.getCenter(_hook).setY(bounds.max.y)
    const swell = Math.sin(t * Math.PI)
    if (m.motion === 'hop') pose(node, pivot, 0.035 * Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t), 0, 0, 1)
    else if (m.motion === 'shake') pose(node, pivot, 0, 0.003 * Math.sin(t * 210) * swell, 0, 1)
    else if (m.motion === 'simmer') pose(node, pivot, 0, 0.0012 * Math.sin(t * 190) * swell, 0.008 * Math.sin(t * 150) * swell, 1)
    // From the pegs they hang on, dying away.
    else if (m.motion === 'sway')
      pose(node, hook, 0, 0, 0.16 * Math.sin(t * 16) * (1 - t) ** 1.5, 1, _x)
    else if (m.motion === 'swing')
      pose(node, hook, 0, 0, 0.2 * Math.sin(t * 17) * (1 - t) ** 1.6, 1)
    // A washing machine: gets going, tumbles, coasts to a stop upright.
    else pose(node, bounds.getCenter(_hook), 0, 0, -Math.PI * 12 * t * t * (3 - 2 * t), 1)
    if (t >= 1) {
      pose(node, pivot, 0, 0, 0, 1)
      running.delete(id)
    }
  }
  return running.size > 0
}

function pulseNode(node: THREE.Object3D, pivot: THREE.Vector3, amount: number) {
  const scale = 1 + amount * 0.02
  const now = (node.userData.pulse as number | undefined) ?? 1
  if (Math.abs(now - scale) < 1e-4 && scale !== 1) return
  if (now === scale) return
  node.userData.pulse = scale
  pose(node, pivot, 0, 0, 0, scale)
}
