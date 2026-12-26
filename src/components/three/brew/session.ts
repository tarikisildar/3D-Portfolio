import * as THREE from 'three'
import { fovForAspect } from '../arrival/overview'
import { rigState } from '../rigState'
import type { Shot } from '../shots'
import { brew } from './brewStore'
import { HOT, Sim, type Thing } from './sim'
import { Sounds } from './sounds'
import { viewFor, type Table, type View } from './table'

/**
 * One go at making coffee: the Sim, the hands on it, and the way between the
 * picture and the page. Scene feeds it frames, Hud feeds it fingers.
 */

/** Height of the bar over the stage, and of the strip under it. */
const TOP = 52 + 14
const FOV = 26
/** In metres. */
const FARTHEST = 1.35
/** Pixels a pointer may wander and still have been a tap. */
const TAP = 9
/** How far a finger has to go for the water to go as far, in stage pixels per centimetre. */
const FINGER = 26

export type Handle = { thing: Thing; hold: boolean; primary: boolean }

type Grip = { thing: Thing; id: number; x: number; y: number; moved: boolean; touch: boolean; aim: { x: number; y: number }; way: THREE.Vector2 }

export class Session {
  sim = new Sim()
  table: Table | null = null
  camera: THREE.Camera | null = null
  private wake = () => {}
  readonly sounds = new Sounds()
  /** Goes up when React has something to do. */
  private listeners = new Set<() => void>()
  /** Written straight to the page, every frame. */
  paint: (() => void) | null = null
  private grip: Grip | null = null
  private keys = new Set<string>()
  private pointer = { x: 0, y: 0 }
  private keyboard: Thing | null = null
  size = { width: 1, height: 1 }
  /** What the words cover: the foot of the stage, or on a wide one its left and its top. */
  private cover = { foot: 120, left: 0, top: 0 }
  private framed = ''
  private stamp = ''
  private now = 0

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  /** What the page is built from; the numbers are painted. */
  snapshot = () => this.stamp

  attach(table: Table, camera: THREE.Camera, wake: () => void) {
    this.table = table
    this.camera = camera
    this.wake = wake
    this.framed = ''
    wake()
  }
  detach() {
    this.table = null
    this.camera = null
    this.wake = () => {}
  }
  again() {
    this.sim = new Sim()
    this.letGo()
    this.table?.reset()
    this.wake()
  }
  setCover(foot: number, left: number, top: number) {
    if (foot === this.cover.foot && left === this.cover.left && top === this.cover.top) return
    this.cover = { foot, left, top }
    this.framed = ''
    this.wake()
  }

  // ------------------------------------------------------------ what to touch

  handles(): Handle[] {
    const { sim } = this
    const list: Handle[] = []
    const add = (thing: Thing, hold: boolean, primary = true) => list.push({ thing, hold, primary })
    switch (sim.stage) {
      case 'weigh': {
        const enough = sim.weight > 29.2
        add('bag', true, !enough)
        if (sim.weight >= 5) add('cup', false, enough)
        break
      }
      case 'load':
        add('cup', false)
        break
      case 'switch':
        add('kettle', false)
        break
      case 'grind':
        add('crank', true)
        if (sim.heating && sim.temperature > HOT - 12) add('kettle', false, false)
        break
      case 'heat':
        add('kettle', false)
        break
      case 'fill':
        add('kettle', true)
        break
      case 'filter':
        add('paper', false)
        break
      case 'grounds':
        add('jar', false)
        break
      case 'bloom':
      case 'first':
      case 'second':
        add('pour', true)
    }
    return list
  }
  /** Where something is on the stage, in CSS pixels. */
  place(thing: Thing) {
    const box = this.table?.reach(thing)
    if (!box) return null
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let i = 0; i < 8; i++) {
      const p = this.project(_v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z))
      if (!p) return null
      x0 = Math.min(x0, p.x)
      x1 = Math.max(x1, p.x)
      y0 = Math.min(y0, p.y)
      y1 = Math.max(y1, p.y)
    }
    // Never under the bar, nor past the edges of the stage.
    return {
      x0: Math.max(10, x0),
      y0: Math.max(TOP - 4, this.cover.top + 10, y0),
      x1: Math.min(this.size.width - 10, x1),
      y1: Math.min((rigState.stage || this.size.height) - 10, y1),
    }
  }
  private project(at: THREE.Vector3) {
    if (!this.table || !this.camera) return null
    const { width, height } = this.size
    const v = this.table.root.localToWorld(at).project(this.camera)
    return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height }
  }
  /** Where the pointer meets a level plane at the height of a point, in the table's metres. */
  private meet(x: number, y: number, level: THREE.Vector3) {
    if (!this.table || !this.camera) return null
    const { width, height } = this.size
    const near = this.table.root.worldToLocal(_v.set((x / width) * 2 - 1, 1 - (y / height) * 2, -1).unproject(this.camera))
    const far = this.table.root.worldToLocal(_w.set((x / width) * 2 - 1, 1 - (y / height) * 2, 1).unproject(this.camera))
    const t = (level.y - near.y) / (far.y - near.y)
    return t > 0 ? near.lerp(far, t).sub(level) : null
  }

  // ------------------------------------------------------------------ fingers

  /** x and y from the corner of the stage. */
  down(thing: Thing, id: number, x: number, y: number, touch: boolean) {
    if (this.grip) return
    const { sim } = this
    const way = new THREE.Vector2()
    const box = this.table?.reach(thing)
    if (box && this.table) {
      const a = this.project(box.getCenter(new THREE.Vector3()))
      const b = this.project(this.table.target(thing))
      if (a && b) way.set(b.x - a.x, b.y - a.y)
    }
    this.grip = { thing, id, x, y, moved: false, touch, aim: { ...sim.aim }, way }
    this.pointer = { x, y }
    if (thing === 'pour' && !touch) this.steer(x, y)
    if (thing === 'bag' || thing === 'crank' || thing === 'pour' || (thing === 'kettle' && sim.stage === 'fill')) sim.hold(thing, true)
    this.wake()
  }
  move(id: number, x: number, y: number) {
    this.pointer = { x, y }
    const { grip, sim } = this
    if (!grip) {
      // The mouse leads the spout around before anything is poured.
      if (this.pours()) this.steer(x, y)
      return
    }
    if (grip.id !== id) return
    const dx = x - grip.x
    const dy = y - grip.y
    if (!grip.moved && Math.hypot(dx, dy) > TAP) {
      grip.moved = true
      if (grip.thing === 'cup' && sim.stage === 'weigh') sim.tap('cup')
      if (grip.thing === 'cup' || grip.thing === 'paper' || grip.thing === 'jar') sim.hold(grip.thing, true)
    }
    if (grip.thing === 'pour') {
      if (grip.touch) sim.steer(grip.aim.x + dx / FINGER, grip.aim.y + dy / FINGER)
      else this.steer(x, y)
    } else if (grip.moved && (grip.thing === 'cup' || grip.thing === 'paper' || grip.thing === 'jar')) {
      const length = grip.way.lengthSq()
      sim.drag(length ? (dx * grip.way.x + dy * grip.way.y) / length : 0)
    }
    this.wake()
  }
  up(id: number, cancelled = false) {
    const { grip, sim } = this
    if (!grip || grip.id !== id) return
    this.grip = null
    sim.hold(grip.thing, false)
    if (!cancelled) {
      if (!grip.moved && grip.thing !== 'bag' && grip.thing !== 'crank' && grip.thing !== 'pour' && !(grip.thing === 'kettle' && sim.stage === 'fill')) sim.tap(grip.thing)
      else if (grip.moved) {
        sim.drop()
        if (grip.thing === 'kettle' && sim.stage !== 'fill') sim.tap('kettle')
      }
    }
    this.wake()
  }
  private pours = () => this.sim.stage === 'bloom' || this.sim.stage === 'first' || this.sim.stage === 'second'
  private steer(x: number, y: number) {
    const at = this.table && this.meet(x, y, this.table.surface)
    if (!at) return
    this.sim.steer(at.x * 100, at.z * 100)
    this.wake()
  }

  // --------------------------------------------------------------------- keys

  /** Space or Enter on what is to be done now; true if it was of use. */
  press(on: boolean) {
    const { sim } = this
    if (!on) {
      if (this.keyboard) sim.hold(this.keyboard, false)
      this.keyboard = null
      this.wake()
      return
    }
    const now = this.handles().find((h) => h.primary)
    if (!now) return
    if (now.hold) {
      this.keyboard = now.thing
      sim.hold(now.thing, true)
    } else sim.tap(now.thing)
    this.wake()
  }
  /** One go at something that is otherwise held, for those who can only click. */
  nudge(thing: Thing) {
    const { sim } = this
    if (!this.handles().some((h) => h.thing === thing && h.hold)) sim.tap(thing)
    else if (!this.keyboard) {
      this.keyboard = thing
      sim.hold(thing, true)
      window.setTimeout(() => this.press(false), 1400)
    }
    this.wake()
  }
  arrow(key: string, on: boolean) {
    if (on) this.keys.add(key)
    else this.keys.delete(key)
    this.wake()
  }
  /** The window lost its focus, or the game is over: no hand is on anything. */
  letGo() {
    this.grip = null
    this.keys.clear()
    this.keyboard = null
    this.sim.letGo()
    this.wake()
  }
  /** Left it too cold: the kettle can go back on. */
  reheat() {
    this.sim.press()
    this.wake()
  }

  // ------------------------------------------------------------------- frames

  /** Steps everything; false once nothing moves any more. */
  step(delta: number, eye: THREE.Vector3, still: boolean) {
    const { sim, table, grip } = this
    if (!table) return false
    const dt = Math.min(delta, 0.1)
    this.now += dt
    if (sim.stage === 'grind') {
      if (grip?.thing === 'crank') {
        // The arm follows the finger round, as fast as the beans let it.
        const at = this.meet(this.pointer.x, this.pointer.y, table.axle)
        const off = at && Math.hypot(at.x, at.z) > 0.012 ? wrap(Math.atan2(at.z, at.x) - table.armAngle) : 0
        table.way = Math.sign(off) || 1
        sim.crank(Math.abs(off) > 0.06 && grip.moved ? Math.abs(off) * 9 : 0)
      } else if (this.keyboard === 'crank') {
        table.way = 1
        sim.crank(7)
      }
    }
    if (this.pours()) {
      // A hand that was too early is simply in time.
      if (grip?.thing === 'pour' && !sim.isHeld('pour')) sim.hold('pour', true)
      const step = 4.2 * dt
      const dx = (this.keys.has('ArrowRight') ? step : 0) - (this.keys.has('ArrowLeft') ? step : 0)
      const dy = (this.keys.has('ArrowDown') ? step : 0) - (this.keys.has('ArrowUp') ? step : 0)
      if (dx || dy) sim.steer(sim.aim.x + dx, sim.aim.y + dy)
    }
    // In small steps, so a slow frame does not spill anything.
    const n = Math.ceil(dt / 0.034)
    let moving = false
    for (let i = 0; i < n; i++) moving = sim.step(dt / n) || moving
    table.update(sim, dt, { eye, still })
    this.sounds.step(sim, this.now)
    this.frame()

    const stamp = [sim.stage, this.handles().map((h) => h.thing + h.primary).join('-'), brew.get().shot ? 1 : 0, this.chilly].join()
    if (stamp !== this.stamp) {
      this.stamp = stamp
      for (const listener of this.listeners) listener()
    }
    this.paint?.()
    return moving || table.restless || Boolean(grip) || this.keys.size > 0
  }
  /** The water is not as hot as it should be, and there is still time to do something about it. */
  get chilly() {
    const { sim } = this
    return sim.stage === 'fill' && sim.jug === 0 && sim.temperature < HOT - 2
  }

  /** Puts the camera where the view of this step fills what the page leaves free. */
  private frame() {
    const { width } = this.size
    const stage = rigState.stage || this.size.height
    const view = viewFor(this.sim.stage)
    const key = [this.sim.stage === 'rest' ? 'pour' : view.at.join(), width, stage, this.cover.foot, this.cover.left, this.cover.top].join()
    if (key === this.framed || !this.table) return
    this.framed = key
    brew.aim(shotOf(view, this.table.root, width, stage, this.cover))
  }
}

function shotOf({ at, size, turn, tilt }: View, root: THREE.Object3D, width: number, stage: number, { foot, left, top }: { foot: number; left: number; top: number }): Shot {
  const y0 = Math.max(TOP, top + 14)
  const free = { x0: left + 14, x1: width - 14, y0, y1: Math.max(y0 + 80, stage - foot - 10) }
  const slope = Math.tan(THREE.MathUtils.degToRad(fovForAspect(FOV, width / stage)) / 2)
  // Pixels per metre at which the whole of it just fits.
  // Never so far back that the other side of the kitchen gets in the way.
  const scale = Math.max(
    Math.min((free.x1 - free.x0) / size[0], (free.y1 - free.y0) / size[1]),
    stage / (2 * slope * FARTHEST)
  )
  const distance = stage / (2 * slope * scale)
  const quaternion = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(-THREE.MathUtils.degToRad(tilt), THREE.MathUtils.degToRad(turn), 0, 'YXZ')
  )
  const position = new THREE.Vector3(
    -((free.x0 + free.x1) / 2 - width / 2) / scale,
    ((free.y0 + free.y1) / 2 - stage / 2) / scale,
    distance
  )
    .applyQuaternion(quaternion)
    .add(_v.set(...at))
  root.updateWorldMatrix(true, false)
  return {
    position: root.localToWorld(position),
    quaternion: new THREE.Quaternion()
      .setFromRotationMatrix(new THREE.Matrix4().extractRotation(root.matrixWorld))
      .multiply(quaternion),
    fov: FOV,
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const _v = new THREE.Vector3()
const _w = new THREE.Vector3()

/** There is one worktop, so there is one of these. */
export const session = new Session()
