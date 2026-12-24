import * as THREE from 'three'
import type { WallSwitchPlace } from '@/data/chapters'

/**
 * The switch on the wall of a light that hangs out of reach.
 *
 * It is part of the baked walls. Its rocker is taken out of them, as a second
 * index into the same buffers, so it can tilt and still wear the light it was
 * baked with. The pilot lamp that shows where it is in the dark is only drawn:
 * it is far too weak to light anything.
 */

/** Half the plate and half the rocker, with a little room for rounding. */
const PLATE = 0.0375
const ROCKER = 0.028
const DEPTH = 0.02
/** Radians either way, and how long a click takes to get there, in seconds. */
const TILT = THREE.MathUtils.degToRad(5)
const CLICK = 0.07
/** In front of the rocker, however it is tilted. */
const PROUD = 0.0135
const GLOW_SIZE = 0.16
const AMBER = '#ff7d1c'

/** For what is drawn over the room: seen by the camera, not by the reflections. */
export const OVERLAY_LAYER = 1

export class WallSwitch {
  readonly at: THREE.Vector3
  readonly facing: THREE.Vector3
  /** What there is to point at. */
  readonly box: THREE.Box3
  private readonly rocker: THREE.Mesh | null
  private readonly rest = new THREE.Matrix4()
  /** From the rocker's parent to the room. */
  private readonly toRoom = new THREE.Matrix4()
  private readonly axis: THREE.Vector3
  /** -1 for off, 1 for on; NaN until it is known. */
  private lean = NaN
  private readonly pilot = new THREE.Group()
  private readonly lens = new THREE.MeshBasicMaterial({
    color: AMBER,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  private readonly glow: THREE.MeshBasicMaterial
  private readonly shapes = [new THREE.PlaneGeometry(0.008, 0.02), new THREE.PlaneGeometry(GLOW_SIZE, GLOW_SIZE)]

  constructor(
    readonly lamp: string,
    { at, facing }: WallSwitchPlace,
    root: THREE.Object3D,
    extras: THREE.Object3D,
    disc: THREE.Texture | null
  ) {
    this.at = new THREE.Vector3(...at)
    this.facing = new THREE.Vector3(...facing).normalize()
    this.axis = new THREE.Vector3(0, 1, 0).cross(this.facing)
    this.box = new THREE.Box3().setFromCenterAndSize(
      this.at,
      new THREE.Vector3(
        2 * (this.facing.x ? DEPTH / 2 : PLATE),
        2 * PLATE,
        2 * (this.facing.z ? DEPTH / 2 : PLATE)
      )
    )
    this.rocker = root.getObjectByProperty('name', `rocker_${lamp}`) as THREE.Mesh | undefined ?? null
    if (this.rocker?.parent) {
      this.rest.copy(this.rocker.userData.rest)
      this.toRoom.copy(root.matrixWorld).invert().multiply(this.rocker.parent.matrixWorld)
    }

    this.glow = new THREE.MeshBasicMaterial({
      color: AMBER,
      alphaMap: disc,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    const materials = disc ? [this.lens, this.glow] : [this.lens]
    materials.forEach((material, i) => {
      const mesh = new THREE.Mesh(this.shapes[i], material)
      mesh.layers.set(OVERLAY_LAYER)
      mesh.raycast = () => {}
      mesh.renderOrder = 4 - i
      this.pilot.add(mesh)
    })
    this.pilot.position.copy(this.at).addScaledVector(this.facing, PROUD)
    this.pilot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.facing)
    this.pilot.visible = false
    extras.add(this.pilot)
  }

  /** `dark` is how much the pilot has to be seen, 0..1. True while it moves. */
  step(dt: number, still: boolean, on: boolean, dark: number) {
    this.pilot.visible = dark > 0.01
    this.lens.opacity = dark
    this.glow.opacity = 0.5 * dark
    const goal = on ? 1 : -1
    if (this.lean === goal) return false
    const step = (2 * dt) / CLICK
    const known = !Number.isNaN(this.lean)
    this.lean = still || !known ? goal : this.lean + THREE.MathUtils.clamp(goal - this.lean, -step, step)
    if (this.rocker) {
      _pivot.makeTranslation(this.at)
      _turn.makeRotationAxis(this.axis, this.lean * TILT)
      _back.makeTranslation(-this.at.x, -this.at.y, -this.at.z)
      this.rocker.matrix
        .copy(this.toRoom)
        .invert()
        .multiply(_pivot)
        .multiply(_turn)
        .multiply(_back)
        .multiply(this.toRoom)
        .multiply(this.rest)
      this.rocker.matrixWorldNeedsUpdate = true
    }
    return this.lean !== goal
  }

  dispose() {
    this.lens.dispose()
    this.glow.dispose()
    for (const shape of this.shapes) shape.dispose()
  }
}

const _pivot = new THREE.Matrix4()
const _turn = new THREE.Matrix4()
const _back = new THREE.Matrix4()

/**
 * Take the rockers out of the walls, before the walls are given their
 * materials. The room outlives a visit to it, so this may be done already.
 */
export function freeRockers(root: THREE.Object3D, places: Record<string, WallSwitchPlace>) {
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert()
  for (const [lamp, { at, facing }] of Object.entries(places)) {
    const name = `rocker_${lamp}`
    if (root.getObjectByProperty('name', name)) continue
    const reach = new THREE.Vector3(...facing.map((f) => (f ? DEPTH : ROCKER)))
    const box = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...at), reach.multiplyScalar(2))
    const walls: THREE.Mesh[] = []
    root.traverse((o) => {
      const named = o.userData.name ?? o.parent?.userData.name
      if (o instanceof THREE.Mesh && named === 'cut' && o.geometry.index) walls.push(o)
    })
    for (const wall of walls) {
      const { position } = wall.geometry.attributes
      const index = wall.geometry.index!
      const toRoom = new THREE.Matrix4().multiplyMatrices(inverse, wall.matrixWorld)
      const inside = new Uint8Array(position.count)
      const p = new THREE.Vector3()
      for (let i = 0; i < position.count; i++) {
        if (box.containsPoint(p.fromBufferAttribute(position, i).applyMatrix4(toRoom))) inside[i] = 1
      }
      const taken: number[] = []
      const left: number[] = []
      for (let i = 0; i < index.count; i += 3) {
        const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
        ;(corners.every((c) => inside[c]) ? taken : left).push(...corners)
      }
      if (!taken.length) continue
      wall.geometry.setIndex(left)
      const geometry = new THREE.BufferGeometry()
      for (const [key, attribute] of Object.entries(wall.geometry.attributes)) geometry.setAttribute(key, attribute)
      geometry.setIndex(taken)
      const rocker = new THREE.Mesh(geometry, wall.material)
      wall.updateMatrix()
      rocker.matrixAutoUpdate = false
      rocker.matrix.copy(wall.matrix)
      rocker.name = name
      rocker.userData = { name: 'cut', rest: wall.matrix.clone() }
      wall.parent!.add(rocker)
      rocker.updateWorldMatrix(false, false)
      break
    }
  }
}
