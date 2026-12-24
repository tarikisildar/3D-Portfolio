import * as THREE from 'three'
import type { FloorPlan, WallSwitchPlace } from '@/data/chapters'
import type { Spot } from '../walk/ground'
import { survey } from '../walk/survey'
import type { Lightmaps } from './lightmaps'
import type { LightRig } from './lightRig'
import {
  canClip,
  clipWhileDrawn,
  createCap,
  createCaptureMaterial,
  createMaterial,
  createRoomUniforms,
  type RoomUniforms,
  type ShadeUniforms,
} from './materials'
import { createMirror, createOutlook, createPane, createWindowUniforms, paintSkyline } from './windows'
import { naturalWeights } from './daylight'
import { createIdleScreen } from './idleScreens'
import { createSheet, LABEL_OPACITY, paintLabel } from './sheet'
import { Effects } from './effects'
import { freeRockers, WallSwitch } from './wallSwitch'
import { PAPER } from '../arrival/paper'
import type { Chapter, Rect } from '@/data/chapters'
import type { Air } from './weather'

/**
 * Dresses the loaded model: finds the parts by the names in
 * models-src/apartment/README.md, gives each its material, and keeps the
 * pieces that change (section cut, glow, reflections) in step with the light.
 */

/** Where reflections are taken from: eyes that sit as often as they stand. */
const CUBE_HEIGHT = 1.25

/** Wall height left standing in the overview. */
const CUT_LOW = 1.3
/** Clear of the ceiling: nothing is cut. */
const CUT_NONE = 2.75

/** Constant little lights, as emitted colour. */
const GLOWS: Record<string, [number, number, number]> = {
  glow_tank: [0.11, 0.16, 0.1],
  glow_pumpkin: [0.32, 0.11, 0.02],
}
const GLOW_DEFAULT: [number, number, number] = [0.12, 0.1, 0.07]
/** Lamps, in exposed units: 1 is a well lit white wall. */
const SHADE_LEVEL = 1.15
const BULB_LEVEL = 6
/** Stray light, as a share of the average; more from above, where it is a model. */
const FLOOR_INSIDE = 0.045
const FLOOR_OVERVIEW = 0.3

/** Something in the room a visitor can point at. */
export type Target = {
  /** `lamp:arc`, `object:boombox` */
  key: string
  kind: 'lamp' | 'object'
  id: string
  /** Room-space boxes, one per separate part. */
  boxes: THREE.Box3[]
  node: THREE.Object3D | null
  /** Middle of its underside: what it stands, tips and swells on. */
  pivot: THREE.Vector3
  /** All of it, for motions about the middle or the top. */
  bounds: THREE.Box3
  /** On a wall: the way it looks into the room. It cannot be used from behind. */
  facing?: THREE.Vector3
}

/** A layer no camera looks at. */
const HIDDEN = 31

const PART = /^(shade|bulb|glow|screen|object)_(.+)$/

/**
 * The name the part was given in Blender. The loader renames objects to keep
 * names unique and splits a mesh with several materials into a group, but it
 * leaves the original on the node.
 */
function partOf(object: THREE.Object3D, root: THREE.Object3D) {
  for (let o: THREE.Object3D | null = object; o && o !== root; o = o.parent) {
    if (typeof o.userData.name === 'string') return { name: o.userData.name, node: o }
  }
  return { name: object.name, node: object }
}

export class ApartmentView {
  readonly uniforms: RoomUniforms
  readonly windows = createWindowUniforms()
  readonly targets: Target[] = []
  private readonly meshes: { mesh: THREE.Mesh; name: string; capture: THREE.ShaderMaterial | null }[] = []
  private readonly glows: { lamp: string; bulb: boolean; color: THREE.Color; uniform: { value: THREE.Color } }[] = []
  private readonly steady: { color: THREE.Color; uniform: { value: THREE.Color } }[] = []
  private readonly switches: WallSwitch[] = []
  /** Every lamp's own boxes, whether it is switched there or not. */
  private readonly fittings: { lamp: string; boxes: THREE.Box3[] }[] = []
  private readonly halos: { lamp: string; sprite: THREE.Sprite; color: THREE.Color }[] = []
  private readonly caps: { mesh: THREE.Object3D; baseY: number }[] = []
  /** Drawn on the ground, for the overview only. */
  private readonly plan: THREE.Object3D[] = []
  /** Bulbs at the ceiling: gone when the ceiling is. */
  private readonly high: { object: THREE.Object3D; y: number }[] = []
  private readonly glass: THREE.Box3[] = []
  private readonly rooms: Rect[]
  /** Where the walls are cut in the overview. */
  private readonly low: number
  /** Where they are cut when they are not: just above everything. */
  private readonly none: number
  /** Height of the ceiling, or of all there is. */
  readonly ceiling: number
  readonly effects: Effects
  /** How far the boombox cones are out, 0..1. */
  readonly pulse = { value: 0 }
  /** Index into rooms of the reflections in use. */
  private room = -1
  private readonly labels: THREE.MeshBasicMaterial[] = []
  private readonly disposables: { dispose(): void }[] = []
  private readonly cube: THREE.WebGLCubeRenderTarget
  private readonly cubeCamera: THREE.CubeCamera
  /** Light level the reflection cube was taken at. */
  private cubeMean = 0
  private cubeRevision = -1
  private readonly lightMap: THREE.Texture

  constructor(
    private readonly gl: THREE.WebGLRenderer,
    private readonly root: THREE.Object3D,
    /** Same place in the world as the room, for what is added to it. */
    private readonly extras: THREE.Object3D,
    maps: Lightmaps,
    /** Without a plan the whole model counts as one room. */
    { plan, cut = CUT_LOW, plainView = false, lamps }: Partial<NonNullable<Chapter['baked']>> = {}
  ) {
    this.low = cut
    root.updateWorldMatrix(true, true)
    const all = new THREE.Box3().setFromObject(root).applyMatrix4(root.matrixWorld.clone().invert())
    const extent: Rect = plan?.extent ?? [all.min.x, all.min.z, all.max.x, all.max.z]
    this.rooms = plan?.rooms.length ? plan.rooms : [extent]
    const ceiling = root.getObjectByName('ceiling')
    this.ceiling = ceiling
      ? new THREE.Box3().setFromObject(ceiling).applyMatrix4(root.matrixWorld.clone().invert()).min.y + 0.05
      : all.max.y
    this.none = Math.max(CUT_NONE, this.ceiling + 0.15)
    this.uniforms = createRoomUniforms(this.rooms, extent)
    this.effects = new Effects(extras)
    this.lightMap = maps.target.texture
    const u = this.uniforms
    this.place()

    const size = maps.small ? 64 : 128
    this.cube = new THREE.WebGLCubeRenderTarget(size, {
      type: maps.packed ? THREE.UnsignedByteType : THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      colorSpace: THREE.NoColorSpace,
    })
    // As a child of the room, so the cube's axes are the room's.
    this.cubeCamera = new THREE.CubeCamera(0.05, 40, this.cube)
    u.uRoomCube.value = this.cube.texture
    u.uCubeSize.value = size

    this.dress(
      maps,
      Object.fromEntries(Object.entries(lamps ?? {}).flatMap(([id, lamp]) => (lamp.switch ? [[id, lamp.switch]] : [])))
    )

    const town = paintSkyline(maps.small, plainView)
    if (town) {
      this.windows.uSkyline.value = town.colour
      this.windows.uSkylineLights.value = town.lights
      this.disposables.push(town.colour, town.lights)
    }

    const sheet = createSheet(u, u.uOuter.value)
    this.extras.add(sheet)
    this.plan.push(sheet)
    this.disposables.push(sheet.geometry, sheet.material as THREE.Material)

    this.extras.add(this.cubeCamera)
    this.extras.updateWorldMatrix(true, true)
    this.enter(0)
    maps.probes = this.probe()
  }

  /** Reflections belong to a room: take them again in the one just entered. */
  enter(room: number) {
    const index = this.rooms[room] ? room : 0
    if (index === this.room) return
    this.room = index
    const [x0, z0, x1, z1] = this.rooms[index]
    const u = this.uniforms
    u.uBoxMin.value.set(x0, 0, z0)
    u.uBoxMax.value.set(x1, this.ceiling, z1)
    u.uCubeAt.value.set((x0 + x1) / 2, CUBE_HEIGHT, (z0 + z1) / 2)
    this.cubeCamera.position.copy(u.uCubeAt.value)
    this.cubeCamera.updateMatrixWorld(true)
    this.cubeRevision = -1
  }

  /** Which room a point is in, or -1. */
  roomAt(p: THREE.Vector3) {
    if (p.y > this.ceiling) return -1
    return this.rooms.findIndex((r) => within(r, p.x, p.z))
  }

  /**
   * Where in the light atlas each room's large surfaces are, so its brightness
   * can be read off a map. Small things are left out: there are a hundred
   * thousand triangles of them and they say little about the room.
   */
  private probe() {
    const found = this.rooms.map(() => [] as number[])
    const toRoom = new THREE.Matrix4()
    for (const { mesh, name } of this.meshes) {
      const { position, uv1 } = mesh.geometry.attributes
      const { index } = mesh.geometry
      if (!uv1 || !index || (name !== 'static' && name !== 'cut')) continue
      toRoom.multiplyMatrices(this.uniforms.uRoomInverse.value, mesh.matrixWorld)
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
        _a.fromBufferAttribute(position, a).applyMatrix4(toRoom)
        _b.fromBufferAttribute(position, b).applyMatrix4(toRoom)
        _v.fromBufferAttribute(position, c).applyMatrix4(toRoom)
        const cx = (_a.x + _b.x + _v.x) / 3
        const cz = (_a.z + _b.z + _v.z) / 3
        const cy = (_a.y + _b.y + _v.y) / 3
        const area = _b.sub(_a).cross(_v.sub(_a)).length() / 2
        if (area < 0.004 || cy > this.ceiling - 0.1) continue
        const room = this.rooms.findIndex((r) => within(r, cx, cz))
        if (room < 0) continue
        found[room].push(
          (uv1.getX(a) + uv1.getX(b) + uv1.getX(c)) / 3,
          (uv1.getY(a) + uv1.getY(b) + uv1.getY(c)) / 3,
          area
        )
      }
    }
    return found.map((list) => new Float32Array(list))
  }

  /** Whether any window is in the camera's view, for things only seen there. */
  seesWindow(camera: THREE.Camera) {
    _frustum.setFromProjectionMatrix(
      _matrix
        .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .multiply(this.root.matrixWorld)
    )
    return this.glass.some((box) => _frustum.intersectsBox(box))
  }

  /** The same for one of the targets. Call after seesWindow(). */
  sees(target: Target) {
    return _frustum.intersectsBox(target.bounds)
  }

  /** Re-read where the chapter put the room. */
  place() {
    this.root.updateWorldMatrix(true, false)
    const inverse = this.uniforms.uRoomInverse.value.copy(this.root.matrixWorld).invert()
    // Rotation only: directions must keep their length.
    const m = new THREE.Matrix4().extractRotation(inverse)
    this.uniforms.uToRoom.value.setFromMatrix4(m)
  }

  private dress(maps: Lightmaps, places: Record<string, WallSwitchPlace>) {
    const u = this.uniforms
    freeRockers(this.root, places)
    const cache = new Map<string, THREE.Material>()
    const boxes = new Map<string, Target>()

    const found: THREE.Mesh[] = []
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) found.push(o)
    })

    const boxOf = (mesh: THREE.Mesh) => {
      mesh.geometry.computeBoundingBox()
      return mesh.geometry
        .boundingBox!.clone()
        .applyMatrix4(new THREE.Matrix4().multiplyMatrices(u.uRoomInverse.value, mesh.matrixWorld))
    }
    const target = (kind: Target['kind'], id: string, box: THREE.Box3, node: THREE.Object3D | null) => {
      const key = `${kind}:${id}`
      const entry = boxes.get(key)
      if (entry) {
        // The parts of an object are one thing to point at; the bulbs of a
        // lamp can be metres apart.
        if (kind === 'object') entry.boxes[0].union(box)
        else entry.boxes.push(box)
      } else {
        const made: Target = { key, kind, id, boxes: [box], node, pivot: new THREE.Vector3(), bounds: box }
        boxes.set(key, made)
        if (kind === 'lamp') this.fittings.push({ lamp: id, boxes: made.boxes })
        // One that hangs at the ceiling is switched at the wall instead.
        if (kind !== 'lamp' || !places[id]) this.targets.push(made)
      }
      const { boxes: all, pivot } = boxes.get(key)!
      all[0].getCenter(pivot).setY(all[0].min.y)
    }
    // A shade falls off around its bulb, so the bulbs have to be known first.
    const bulbAt = new Map<string, THREE.Vector3>()
    for (const mesh of found) {
      const { name } = partOf(mesh, this.root)
      if (name.startsWith('bulb_')) bulbAt.set(name.slice(5), boxOf(mesh).getCenter(new THREE.Vector3()))
    }

    for (const mesh of found) {
      const { name, node } = partOf(mesh, this.root)
      const part = PART.exec(name)
      // Materials are shared between nodes (the monitor and the tea tin are
      // both "gloss"), so anything that gets changed below works on a copy.
      const shared = mesh.material as THREE.MeshStandardMaterial
      const source = part || name === 'ceiling' ? shared.clone() : shared
      const hasColor = Boolean(mesh.geometry.attributes.color)
      const baked = Boolean(mesh.geometry.attributes.uv1)
      const lightMap = baked ? this.lightMap : undefined
      const packed = maps.packed
      let capture: THREE.ShaderMaterial | null = null

      const reuse = (key: string, make: () => THREE.Material) => {
        const full = `${key}|${shared.uuid}|${hasColor}|${baked}`
        let material = cache.get(full)
        if (!material) {
          material = make()
          cache.set(full, material)
          this.disposables.push(material)
        }
        return material
      }

      if (name === 'cut_cap') {
        mesh.material = reuse('cap', () => createCap(u))
        this.caps.push({ mesh, baseY: mesh.position.y })
        // The picture gets sharper when it comes to rest (Sharpness.tsx), and
        // the hatching must not appear or vanish with that.
        mesh.onBeforeRender = (gl) => {
          const ratio = gl.getPixelRatio()
          u.uGrain.value = ratio > 1 ? ratio / 2 : 1
        }
      } else if (name === 'private') {
        mesh.material = reuse('private', () => createCap(u, true))
        this.plan.push(mesh)
        this.closeOff(mesh)
      } else if (name === 'glass') {
        this.glass.push(...panesOf(mesh, u.uRoomInverse.value))
        mesh.material = reuse('outlook', () => createOutlook(u, this.windows))
        mesh.renderOrder = -10
        const pane = new THREE.Mesh(mesh.geometry, reuse('pane', () => createPane(u, this.windows)))
        pane.matrixAutoUpdate = false
        pane.matrix.multiplyMatrices(u.uRoomInverse.value, mesh.matrixWorld)
        pane.raycast = () => {}
        this.extras.add(pane)
      } else if (name === 'mirror') {
        mesh.material = reuse('mirror', () => createMirror(u))
      } else {
        capture = createCaptureMaterial(u, this.lightMap, packed)
        capture.vertexColors = hasColor
        capture.uniforms.uMap.value = source.map
        capture.uniforms.uHasMap.value = source.map ? 1 : 0
        capture.uniforms.uColor.value.copy(source.color)
        capture.uniforms.uBaked.value = baked ? 1 : 0
        capture.side = name === 'ceiling' ? THREE.DoubleSide : source.side
        this.disposables.push(capture)

        if (part && (part[1] === 'shade' || part[1] === 'bulb') && maps.groups.has(part[2])) {
          const [, kind, lamp] = part
          const box = boxOf(mesh)
          const group = maps.groups.get(lamp)!
          const color = new THREE.Color(...group.color)
          const glow = { value: new THREE.Color(0, 0, 0) }
          this.glows.push({ lamp, bulb: kind === 'bulb', color, uniform: glow })
          capture.uniforms.uGlow = glow
          target('lamp', lamp, box, null)
          if (kind === 'bulb' && box.min.y > 2.2) this.high.push({ object: mesh, y: box.min.y })
          if (kind === 'shade') {
            const shade: ShadeUniforms = {
              uGlow: glow,
              uShadeMin: { value: box.min },
              uShadeMax: { value: box.max },
              uBulb: { value: bulbAt.get(lamp) ?? box.getCenter(new THREE.Vector3()) },
            }
            source.metalness = 0
            source.roughness = 0.95
            mesh.material = createMaterial(source, u, { lightMap, packed, shade, flat: 'uFlat' }, hasColor)
          } else {
            mesh.material = createMaterial(source, u, { lightMap, packed, glow: { uGlow: glow }, flat: 'uFlat' }, hasColor)
          }
          this.disposables.push(mesh.material as THREE.Material)
        } else if (part?.[1] === 'glow') {
          const glow = { value: new THREE.Color(0, 0, 0) }
          this.steady.push({ color: new THREE.Color(...(GLOWS[name] ?? GLOW_DEFAULT)), uniform: glow })
          capture.uniforms.uGlow = glow
          mesh.material = createMaterial(source, u, { lightMap, packed, glow: { uGlow: glow }, flat: 'uFlat' }, hasColor)
          this.disposables.push(mesh.material as THREE.Material)
        } else if (part?.[1] === 'screen') {
          const glow = { value: new THREE.Color(0, 0, 0) }
          const idle = createIdleScreen(part[2])
          if (idle) {
            source.map = idle
            source.color.setRGB(1, 1, 1)
            this.disposables.push(idle)
          }
          if (source.map) this.steady.push({ color: new THREE.Color(0.17, 0.18, 0.2), uniform: glow })
          mesh.material = createMaterial(source, u, { glow: { uGlow: glow }, flat: 'uFlat' }, hasColor && !idle)
          this.disposables.push(mesh.material as THREE.Material)
        } else {
          // The medals hang on a wall that gets cut, so they go with it.
          const isCut = name === 'cut' || (part?.[1] === 'object' && boxOf(mesh).max.y > 1.6)
          const cut = isCut ? (canClip(this.gl) ? 'clip' : 'fade') : undefined
          const flat = name === 'outside' ? 'uSky' : 'uFlat'
          if (name === 'ceiling') source.side = THREE.FrontSide
          const cones =
            name === 'object_boombox' && source.map
              ? { uConeRect: { value: uvRect(mesh.geometry) }, uPulse: this.pulse }
              : undefined
          mesh.material = reuse(`${cut}|${flat}|${Boolean(cones)}`, () =>
            createMaterial(source, u, { lightMap, packed, cut, flat, cones }, hasColor)
          )
          if (cut === 'clip') clipWhileDrawn(mesh, mesh.material as THREE.Material)
          if (part?.[1] === 'object') target('object', part[2], boxOf(mesh), node)
        }
      }
      this.meshes.push({ mesh, name, capture })
    }

    const disc = this.addHalos(maps)
    for (const [lamp, place] of Object.entries(places)) {
      if (!maps.groups.has(lamp)) continue
      const made = new WallSwitch(lamp, place, this.root, this.extras, disc)
      this.switches.push(made)
      this.disposables.push(made)
      const { box, at, facing } = made
      this.targets.push({ key: `lamp:${lamp}`, kind: 'lamp', id: lamp, boxes: [box], node: null, pivot: at, bounds: box, facing })
    }
  }

  /** Tilt the switches on the walls to match their lamps. True while one is moving. */
  stepSwitches(rig: LightRig, dt: number, still: boolean) {
    let moving = false
    for (const made of this.switches) {
      const lamp = rig.lamps.get(made.lamp)
      const dark = THREE.MathUtils.smoothstep(rig.night, 0.35, 0.8) * (1 - Math.min(1, (lamp?.brightness ?? 0) * 3))
      // From above they are too small to be anything but specks.
      if (made.step(dt, still, lamp?.on ?? false, dark * this.windows.uView.value)) moving = true
    }
    return moving
  }

  /**
   * The bedroom and bathroom are not shown, only that they are there: their
   * floor is hatched and labelled, and wall faces towards them are drawn as
   * outside walls. The node is a few rectangles; read them back from it.
   */
  private closeOff(mesh: THREE.Mesh) {
    const position = mesh.geometry.attributes.position
    const index = mesh.geometry.index
    const toRoom = new THREE.Matrix4().multiplyMatrices(this.uniforms.uRoomInverse.value, mesh.matrixWorld)
    const count = index ? index.count : position.count
    const areas: THREE.Box3[] = []
    // Two triangles to a rectangle.
    for (let i = 0; i + 5 < count; i += 6) {
      const box = new THREE.Box3()
      for (let k = 0; k < 6; k++) {
        const at = index ? index.getX(i + k) : i + k
        box.expandByPoint(_v.fromBufferAttribute(position, at).applyMatrix4(toRoom))
      }
      areas.push(box)
    }
    areas.slice(0, 2).forEach((box, i) => {
      this.uniforms.uPrivate.value[i].set(box.min.x, box.min.z, box.max.x, box.max.z)
    })
    const largest = areas.sort((a, b) => footprint(b) - footprint(a))[0]
    const label = largest && paintLabel('Private')
    if (!label) return
    const plate = new THREE.Mesh(label.geometry, label.material)
    largest.getCenter(plate.position)
    plate.position.y = 0.012
    plate.rotation.set(-Math.PI / 2, 0, 0)
    plate.raycast = () => {}
    this.extras.add(plate)
    this.plan.push(plate)
    this.labels.push(label.material)
    this.disposables.push(label.geometry, label.material, label.texture)
  }

  /**
   * The sheet the model stands on: plaster by day, and by night the same
   * drawing turned negative, light lines on ink.
   */
  drawPaper(background: THREE.Color, day: THREE.Color, night: number) {
    if (night < 0.5) background.copy(day).lerp(DUSK_PAPER, night * 2)
    else background.copy(DUSK_PAPER).lerp(NIGHT_PAPER, night * 2 - 1)
    const u = this.uniforms
    u.uPaper.value.copy(background)
    // Lines turn from ink to plaster; halfway they would vanish into the
    // paper, so the change is quick and sits where the paper is mid-grey.
    const flip = THREE.MathUtils.smoothstep(night, 0.2, 0.34)
    u.uLine.value.copy(INK).lerp(day, flip)
    u.uInk.value.copy(INK).lerp(NIGHT_INK, night)
    u.uHatch.value.copy(HATCH).lerp(NIGHT_HATCH, night)
    u.uExterior.value.copy(EXTERIOR).lerp(NIGHT_EXTERIOR, night)
    for (const material of this.labels) {
      material.color.copy(u.uLine.value)
      material.opacity = LABEL_OPACITY * u.uWash.value
    }
  }

  /** Move the weather outside towards `goal`. True while it is changing. */
  stepAir(goal: Air, dt: number, instant: boolean) {
    const { uAir } = this.windows
    _air.set(goal.cloud, goal.rain, goal.snow, goal.fog)
    if (uAir.value.equals(_air)) return false
    const most = instant ? 1 : dt / 2
    const { x, y, z, w } = uAir.value
    const step = (from: number, to: number) => from + THREE.MathUtils.clamp(to - from, -most, most)
    uAir.value.set(step(x, _air.x), step(y, _air.y), step(z, _air.z), step(w, _air.w))
    return true
  }

  /** How far the arrival has lit the bare model, 0..1; see WASH. */
  wash(amount: number, night: number) {
    this.uniforms.uWash.value = amount
    this.uniforms.uWashSpread.value = 1 - night
  }

  /**
   * A soft disc of light around each shade: what a bloom pass would add, for
   * the price of one quad per lamp.
   */
  private addHalos(maps: Lightmaps) {
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    // Close to the inverse square of the distance, eased to nothing at the rim.
    for (let i = 0; i <= 16; i++) {
      const r = i / 16
      const v = (1 / (1 + 14 * r * r) - 1 / 15) * (15 / 14)
      const grey = Math.round(255 * Math.max(0, v))
      g.addColorStop(r, `rgb(${grey},${grey},${grey})`)
    }
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    const texture = new THREE.CanvasTexture(canvas)
    this.disposables.push(texture)

    for (const { lamp, boxes } of this.fittings) {
      const color = new THREE.Color(...(maps.groups.get(lamp)?.color ?? [1, 0.8, 0.6]))
      // Shade and bulb of one lamp share a halo; separate fittings get their own.
      const merged: THREE.Box3[] = []
      for (const box of boxes) {
        const near = merged.find((m) => m.distanceToPoint(box.getCenter(new THREE.Vector3())) < 0.3)
        if (near) near.union(box)
        else merged.push(box.clone())
      }
      for (const box of merged) {
        const material = new THREE.SpriteMaterial({
          map: texture,
          color: 0x000000,
          transparent: true,
          depthWrite: false,
          // Screen, not add: a halo over a bright wall must not burn out.
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcColorFactor,
          premultipliedAlpha: true,
          toneMapped: false,
        })
        const sprite = new THREE.Sprite(material)
        const extent = box.getSize(new THREE.Vector3())
        sprite.scale.set(extent.x + 0.95, extent.y + 0.95, 1)
        box.getCenter(sprite.position)
        sprite.raycast = () => {}
        sprite.visible = false
        // It stands in the middle of the lamp, so the shade itself covers it.
        this.extras.add(sprite)
        // Hanging from a ceiling, it goes with it, however low the shade comes.
        if (box.min.y > 1.9) this.high.push({ object: sprite, y: Math.max(2.2, box.min.y) })
        this.halos.push({ lamp, sprite, color })
        this.disposables.push(material)
      }
    }
    return texture
  }

  /**
   * The section plane, from how high the camera is and how far the arrival has
   * come. Tied to the camera's own height, so walls rise as it comes down and
   * drop as it leaves, in one movement, wherever a move starts or is broken off.
   */
  setCamera(camera: THREE.Camera, arrival: number, rise = 1) {
    const y = _v.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.uniforms.uRoomInverse.value).y
    const low = this.low * THREE.MathUtils.smoothstep(arrival, 0, 0.75) * rise
    const down = 1 - THREE.MathUtils.smoothstep(y, 2.1, 4.6)
    const cut = low + (this.none - low) * down
    this.uniforms.uCut.value = cut
    this.windows.uView.value = down
    this.uniforms.uOpen.value = 1 - down
    // Fittings on the ceiling go when it does. Layers rather than `visible`,
    // which already says whether the lamp is on.
    for (const { object, y: at } of this.high) object.layers.set(at < cut ? 0 : HIDDEN)
    for (const object of this.plan) object.visible = down < 0.999
    // From outside, a halo would lie on the paper beside the flat as well.
    for (const { sprite } of this.halos) sprite.material.opacity = down
    const showCap = cut < 2.6
    for (const { mesh, baseY } of this.caps) {
      mesh.visible = showCap
      if (mesh.position.y === baseY + cut) continue
      mesh.position.y = baseY + cut
      mesh.updateMatrix()
      mesh.updateMatrixWorld(true)
    }
    return down
  }

  /** Carry the rig's values over to the materials. */
  sync(rig: LightRig) {
    const u = this.uniforms
    u.uExposure.value = rig.exposure
    u.uBalance.value.copy(rig.balance)
    u.uContrast.value = 1.26 - 0.03 * rig.night
    // Daylight comes from everywhere and shows black things well enough.
    u.uSheen.value = 0.35 + 1.95 * rig.night
    u.uSqueeze.value = 0.85 - 0.47 * rig.night
    const best = Math.max(...rig.levels, 1e-6)
    rig.levels.forEach((level, i) => {
      u.uGain.value[i] = Math.min(4, (best / Math.max(level, 1e-6)) ** 0.7)
    })
    u.uFlat.value.copy(rig.ambient)
    u.uFloor.value
      .copy(rig.ambient)
      .multiplyScalar(FLOOR_INSIDE + (FLOOR_OVERVIEW - FLOOR_INSIDE) * u.uOpen.value)
    u.uLit.value = rig.mean * 1.6
    u.uReflect.value = this.cubeMean ? rig.mean / this.cubeMean : 0

    const mix = naturalWeights(rig.elevation)
    const total = mix.day + mix.dusk + mix.night || 1
    this.windows.uSkyMix.value.set(mix.day / total, mix.dusk / total, mix.night / total)
    u.uSky.value.setRGB(
      (0.5 * mix.day + 0.12 * mix.dusk + 0.006 * mix.night) / total,
      (0.6 * mix.day + 0.09 * mix.dusk + 0.009 * mix.night) / total,
      (0.75 * mix.day + 0.12 * mix.dusk + 0.018 * mix.night) / total
    )

    // Lamps keep most of their punch when the eye has opened up for a dark
    // room, without burning out.
    const level = (6 / rig.exposure) ** 0.75
    for (const { lamp, bulb, color, uniform } of this.glows) {
      const state = rig.lamps.get(lamp)
      const brightness = state?.brightness ?? 0
      uniform.value
        .copy(color)
        .multiply(_tint.copy(state?.group.weight ?? _black).multiplyScalar(brightness ? 1 / brightness : 0))
        .multiplyScalar(((bulb ? BULB_LEVEL : SHADE_LEVEL) / rig.exposure) * brightness)
    }
    for (const { color, uniform } of this.steady) {
      uniform.value.copy(color).multiplyScalar(level)
    }
    for (const { lamp, sprite, color } of this.halos) {
      const brightness = rig.lamps.get(lamp)?.brightness ?? 0
      const amount = brightness * (0.08 + 0.2 * rig.night)
      sprite.visible = amount > 0.004
      sprite.material.color.copy(color).multiplyScalar(amount)
    }
  }

  /**
   * Photograph the room for its own reflections. Called while lights change
   * (at intervals) and once when they settle.
   */
  capture(rig: LightRig) {
    if (this.cubeRevision === rig.revision) return
    this.cubeRevision = rig.revision
    const { gl, uniforms: u } = this
    const hidden: THREE.Object3D[] = []
    const cut = u.uCut.value
    const before = this.meshes.map(({ mesh }) => mesh.material)

    for (const { mesh, name, capture } of this.meshes) {
      if (capture) mesh.material = capture
      else if (name !== 'glass' && mesh.visible) {
        mesh.visible = false
        hidden.push(mesh)
      }
    }
    // Windows are the brightest thing in the room by day: they stay, whole.
    const view = this.windows.uView.value
    this.windows.uView.value = 0
    u.uCut.value = this.none
    const background = gl.getClearColor(new THREE.Color())
    const alpha = gl.getClearAlpha()
    // Whatever the walls do not cover, mostly the panes, is sky.
    gl.setClearColor(_sky.copy(u.uSky.value).multiplyScalar(1.4), 1)
    const shadows = gl.shadowMap.autoUpdate
    gl.shadowMap.autoUpdate = false
    const visible = this.root.visible
    this.root.visible = true
    this.cubeCamera.update(gl, this.root as unknown as THREE.Scene)
    this.root.visible = visible
    gl.shadowMap.autoUpdate = shadows
    gl.setClearColor(background, alpha)

    for (const mesh of hidden) mesh.visible = true
    this.meshes.forEach(({ mesh }, i) => {
      mesh.material = before[i]
    })
    this.windows.uView.value = view
    u.uCut.value = cut
    this.cubeMean = rig.mean
    u.uReflect.value = 1
  }

  /** After a lost context the cube is blank until the next capture. */
  restart() {
    this.cubeRevision = -1
    this.cubeMean = 0
  }

  /** Every mesh a ray could be stopped by, for hiding things behind walls. */
  isBlocked(from: THREE.Vector3, to: THREE.Vector3): boolean {
    // Room space in, world space for the ray.
    const a = _a.copy(from).applyMatrix4(this.root.matrixWorld)
    const b = _b.copy(to).applyMatrix4(this.root.matrixWorld)
    const distance = a.distanceTo(b)
    _ray.set(a, b.sub(a).normalize())
    _ray.far = distance
    const walls = this.meshes.filter((m) => m.name === 'cut').map((m) => m.mesh)
    return _ray.intersectObjects(walls, false).some((hit) => {
      if (hit.distance > distance - 0.45) return false
      return _v.copy(hit.point).applyMatrix4(this.uniforms.uRoomInverse.value).y < this.uniforms.uCut.value
    })
  }

  /** Whether anything at all stands between, for what is too small to be seen past it. */
  isHidden(from: THREE.Vector3, to: THREE.Vector3) {
    const a = _a.copy(from).applyMatrix4(this.root.matrixWorld)
    const b = _b.copy(to).applyMatrix4(this.root.matrixWorld)
    _ray.far = a.distanceTo(b)
    _ray.set(a, b.sub(a).normalize())
    const solid = this.meshes.filter((m) => m.capture && m.name !== 'ceiling' && m.name !== 'outside').map((m) => m.mesh)
    return _ray.intersectObjects(solid, false).length > 0
  }

  /** Where a person fits in here, for walking about. */
  survey(plan: FloorPlan, starts: Spot[]) {
    return survey(this.meshes, this.uniforms.uRoomInverse.value, plan, starts)
  }

  dispose() {
    this.effects.dispose()
    this.extras.clear()
    for (const d of this.disposables) d.dispose()
    this.cube.dispose()
  }
}

/** Boxes around the window panes, which are one mesh, for finding them again. */
function panesOf(mesh: THREE.Mesh, toRoom: THREE.Matrix4) {
  const { position } = mesh.geometry.attributes
  const { index } = mesh.geometry
  const matrix = new THREE.Matrix4().multiplyMatrices(toRoom, mesh.matrixWorld)
  const boxes: THREE.Box3[] = []
  for (let i = 0; i < (index?.count ?? position.count); i++) {
    const p = _v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix)
    const near = boxes.find((box) => box.distanceToPoint(p) < 1)
    if (near) near.expandByPoint(p)
    else boxes.push(new THREE.Box3(p.clone(), p.clone()))
  }
  return boxes.map((box) => box.expandByScalar(0.1))
}

const within = ([x0, z0, x1, z1]: Rect, x: number, z: number) => x >= x0 && x <= x1 && z >= z0 && z <= z1

/** The part of its texture a mesh shows, as u, v, width, height. */
function uvRect(geometry: THREE.BufferGeometry) {
  const { uv } = geometry.attributes
  const box = new THREE.Box2()
  for (let i = 0; i < uv.count; i++) box.expandByPoint(new THREE.Vector2(uv.getX(i), uv.getY(i)))
  return new THREE.Vector4(box.min.x, box.min.y, box.max.x - box.min.x, box.max.y - box.min.y)
}

const footprint = (box: THREE.Box3) => (box.max.x - box.min.x) * (box.max.z - box.min.z)

const DUSK_PAPER = new THREE.Color(PAPER[1])
const NIGHT_PAPER = new THREE.Color(PAPER[2])
const INK = new THREE.Color('#2e3338')
const NIGHT_INK = new THREE.Color('#11151a')
const HATCH = new THREE.Color('#5a6067')
const NIGHT_HATCH = new THREE.Color('#3b444d')
const EXTERIOR = new THREE.Color('#d9ccb9')
const NIGHT_EXTERIOR = new THREE.Color('#2f3740')

const _frustum = new THREE.Frustum()
const _matrix = new THREE.Matrix4()
const _v = new THREE.Vector3()
const _air = new THREE.Vector4()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _ray = new THREE.Raycaster()
const _tint = new THREE.Color()
const _black = new THREE.Color(0, 0, 0)
const _sky = new THREE.Color()
