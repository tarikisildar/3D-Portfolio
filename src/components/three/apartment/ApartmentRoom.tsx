'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { Chapter } from '@/data/chapters'
import { play, preload } from '@/utils/roomAudio'
import { ApartmentView, type Target } from './apartmentView'
import { LightRig } from './lightRig'
import type { Lightmaps } from './lightmaps'
import { DARK_FROM, isLampOn, lightStore } from './lightStore'
import { AIR, weather } from './weather'
import { pick, type Pick } from './picking'
import { labelOf, roomObject, roomObjects, type Motion } from './roomObjects'
import { hoverStore } from './hoverStore'
import { visit } from './visit'
import { whenStageSettles } from '../stageStatus'
import { rigState } from '../rigState'
import { arrival } from '../arrival/arrival'
import { reducedMotion } from '../motion'
import { tour, useTour } from './tour'
import { music } from './flatObjects'
import { Walk, type Floor } from '../walk/Walk'
import { TapeDeck } from './tapeDeck'
import { LookRound } from '../walk/LookRound'
import { reach } from '../walk/reach'
import { useBrew } from '../brew/brewStore'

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

/** --bar-h: the bar covers the top of the stage. */
const BAR_HEIGHT = 52

type Props = {
  room: THREE.Group
  maps: Lightmaps
  chapter: Chapter
  /** The room has light in it and can be shown. */
  onLit: () => void
  /** Pointer input is wanted: not travelling, not watching a video. */
  interactive: boolean
  /** A video is on: things can be used, but nothing draws attention to itself. */
  watching: boolean
}

export function ApartmentRoom({ room, maps, chapter, onLit, interactive, watching }: Props) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const get = useThree((s) => s.get)
  const extras = useRef<THREE.Group>(null)
  const [stage, setStage] = useState<{ view: ApartmentView; rig: LightRig } | null>(null)

  const lit = useRef(onLit)
  lit.current = onLit
  const live = useRef(false)
  const { on: brewing, game: brewGame } = useBrew()
  live.current = (interactive || watching) && !brewing

  // Animation bookkeeping, all in refs: none of it is React's business.
  const motions = useRef(new Map<string, Moving>())
  const lastCapture = useRef(0)
  const fallLeft = useRef(0)
  const deck = useRef<TapeDeck | null>(null)
  /** When the last drag ended. */
  const dragged = useRef(-1000)
  const floor = useRef<Floor>(null)
  /** The room the camera is in, by number, or -1. */
  const [roomNumber, setRoomNumber] = useState(-1)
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
      if (cancelled) return
      deck.current = TapeDeck.in(view, maps, room, holder, chapter)
      if (deck.current) invalidate()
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
      deck.current?.dispose(gl)
      deck.current = null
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

  // ------------------------------------------------------ using the things
  const describe = useCallback((target: Target) => {
    if (target.kind === 'lamp') {
      const state = lightStore.get()
      const label = state.lamps.find((l) => l.id === target.id)?.label ?? target.id
      return `${label}: turn ${isLampOn(state, target.id) ? 'off' : 'on'}`
    }
    const object = roomObject(target.id)
    return object ? labelOf(object) : ''
  }, [])
  const view = stage?.view
  const activate = useCallback(
    (target: Target, pan: number) => {
      if (target.kind === 'lamp') return switchLamp(chapter, target.id, pan)
      const object = roomObject(target.id)
      const { node } = target
      if (!object || !node || !view) return
      object.onActivate({
        node,
        pan,
        move: (motion) => {
          if (reducedMotion()) return
          motions.current.set(target.id, { node, motion, t: 0, target })
          invalidate()
        },
        effect: (effect, pane) => {
          if (reducedMotion()) return
          view.effects.play(effect, target.id, target.bounds, pane)
          invalidate()
        },
      })
      invalidate()
    },
    [chapter, view, invalidate]
  )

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
    const wayAt = (e: MouseEvent) => {
      if (!live.current) return null
      const rect = canvas.getBoundingClientRect()
      return reach.at(e.clientX - rect.left, e.clientY - rect.top)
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
      hoverStore.set(p ? { label: describe(p.target), x: p.x, y: p.top } : null)
    }

    let queued = 0
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons || queued) return
      queued = requestAnimationFrame(() => {
        queued = 0
        const p = at(e)
        show(p)
        const way = p ? null : wayAt(e)
        if (way) {
          canvas.style.cursor = 'pointer'
          hoverStore.set({ label: way.label, x: way.x, y: way.top })
        }
        floor.current?.hover(p || way ? null : e)
      })
    }
    const onLeave = () => {
      show(null)
      floor.current?.hover(null)
    }
    let hide = 0
    const onClick = (e: MouseEvent) => {
      if (performance.now() - dragged.current < 80) return
      const p = at(e)
      if (!p) {
        const way = wayAt(e)
        if (way) {
          show(null)
          way.use()
        } else if (live.current) floor.current?.click(e)
        return
      }
      const rect = canvas.getBoundingClientRect()
      const pan = ((e.clientX - rect.left) / rect.width) * 2 - 1
      activate(p.target, pan)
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
  }, [stage, gl, camera, chapter, describe, activate])

  const { inside } = useTour()

  // Somebody is coming: the lamp of that room comes on for them after dark.
  useEffect(() => {
    const greets = chapter.baked?.greets ?? {}
    const place = inside && stage
      ? tour.get().stops.find(({ id, x, z }) => greets[id] && stage.view.roomAt(new THREE.Vector3(x, 0, z)) === roomNumber)
      : undefined
    lightStore.greet(place ? greets[place.id] : null)
    return () => lightStore.greet(null)
  }, [inside, roomNumber, stage, chapter])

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
      music.reset()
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
    // The hallway goes on round a corner that belongs to no room; there it stays
    // the one you came from.
    if (rig.room >= 0 && rig.room !== roomNumber) setRoomNumber(rig.room)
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
    if (view.stepSwitches(rig, dt, still)) more = true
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

    if (deck.current?.step(dt, still)) more = true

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
    <>
      <group
        ref={extras}
        position={chapter.transform.position}
        scale={chapter.transform.scale}
        rotation={chapter.transform.rotation}
      />
      {stage && <Walk view={stage.view} chapter={chapter} floor={floor} dragged={dragged} />}
      {stage && (
        <LookRound
          view={stage.view}
          chapter={chapter}
          active={interactive && !brewing}
          describe={describe}
          activate={activate}
        />
      )}
      {stage && brewing && brewGame && <brewGame.Scene view={stage.view} maps={maps} room={room} chapter={chapter} />}
    </>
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
    // A small switch on the wall is no example of a lamp.
    if (target.kind !== 'lamp' || target.facing) continue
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
