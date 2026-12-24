import * as THREE from 'three'
import type { Chapter, TapeId } from '@/data/chapters'
import { play } from '@/utils/roomAudio'
import { Look } from '../brew/look'
import { slab } from '../brew/shapes'
import { reducedMotion } from '../motion'
import type { ApartmentView } from './apartmentView'
import { music, TAPES } from './flatObjects'
import type { Lightmaps } from './lightmaps'

/**
 * The working part of the boombox: a door that opens, and the cassettes.
 *
 * The baked model has the boombox with its door painted on, and the cassettes'
 * cases, which stay where they are with the light they were baked with. What
 * comes out of them and goes into the boombox is made here, lit by what the
 * lightmap says about the desk.
 *
 * flatObjects.ts decides which tape is wanted. This only ever works its way
 * towards that, from wherever everything is, so changing one's mind halfway
 * needs no special care; once the wanted tape is in and the door is shut it
 * says so, and the music starts.
 */

/** A compact cassette, in metres. */
const WIDTH = 0.1
const HEIGHT = 0.0636
const THICK = 0.0088
/** The painted door on the front of the boombox: its foot, and the plane it is on. */
const FOOT = 0.0335
const FRONT = 0.0534
const DOOR = { width: 0.121, height: 0.069, depth: 0.0146, bar: 0.0055 }
/** Radians the door opens by, and seconds it takes. */
const AJAR = 0.46
const DOOR_SECONDS = 0.24
/** Seconds from the case to the boombox. */
const TRIP = 1.15
/** Parts of a trip: out of the case, over to the door, and down into it. */
const OUT = 0.2
const OVER = 0.72
/** A tape sets off once the one before it has got this far on its way back. */
const CLEAR = 0.5
/** Where the tape that has no case lies: on top of the boombox, by its handle. */
const ON_TOP = new THREE.Vector3(-0.09, 0.1745, 0)
const TEETH = 6

const Y = new THREE.Vector3(0, 1, 0)
const X = new THREE.Vector3(1, 0, 0)
const { smoothstep } = THREE.MathUtils
const turn = (axis: THREE.Vector3, angle: number) => new THREE.Quaternion().setFromAxisAngle(axis, angle)

type Cassette = {
  id: TapeId
  mesh: THREE.Mesh
  /** 0 at home, 1 in the boombox. */
  way: number
  home: { at: THREE.Vector3; turn: THREE.Quaternion }
  /** From home, clear of what it lies in. */
  lift: THREE.Vector3
}

export class TapeDeck {
  private readonly root = new THREE.Group()
  private readonly body = new THREE.Group()
  private readonly door = new THREE.Group()
  private readonly rest = new THREE.Matrix4()
  private readonly restInverse = new THREE.Matrix4()
  private readonly tapes: Cassette[] = []
  private readonly look: Look
  private readonly disposables: { dispose(): void }[] = []
  private readonly turning = { value: 0 }
  private open = 0
  private opening = false
  private readonly release: () => void

  /** Null where there is no such boombox. */
  static in(view: ApartmentView, maps: Lightmaps, room: THREE.Object3D, extras: THREE.Object3D, chapter: Chapter) {
    const place = chapter.baked?.deck
    const node = view.targets.find(({ key }) => key === 'object:boombox')?.node
    return place && node ? new TapeDeck(view, maps, room, extras, chapter, place, node) : null
  }

  private constructor(
    view: ApartmentView,
    maps: Lightmaps,
    room: THREE.Object3D,
    extras: THREE.Object3D,
    chapter: Chapter,
    place: NonNullable<NonNullable<Chapter['baked']>['deck']>,
    private readonly node: THREE.Object3D
  ) {
    room.updateWorldMatrix(true, false)
    this.look = new Look(view.uniforms, maps, room, new THREE.Vector3(...place.light), true)
    const heading = THREE.MathUtils.degToRad(place.turn)
    const at = new THREE.Vector3(...place.at)
    this.rest.compose(at, turn(Y, heading), new THREE.Vector3(1, 1, 1))
    this.body.matrixAutoUpdate = false
    this.body.matrix.copy(this.rest)
    this.root.add(this.body)
    this.build()

    const ids = chapter.baked?.tapes ?? ['mixtape']
    const faces = this.own(drawFaces(ids))
    const shape = this.own(slab(WIDTH, THICK, HEIGHT, 0.003, 0.0006).translate(0, -THICK / 2, 0).rotateX(Math.PI / 2))
    ids.forEach((id, i) => {
      const own = view.targets.find(({ key }) => key === `object:tape_${id}`)
      if (!own && id !== 'mixtape') return
      const mesh = new THREE.Mesh(shape, this.skin(faces, i, ids.length))
      const lies = turn(X, -Math.PI / 2)
      const home = own
        ? {
            at: own.bounds.getCenter(new THREE.Vector3()),
            // Long side along the long side of its case.
            turn: turn(Y, THREE.MathUtils.degToRad(place.cases[id] ?? 0) + Math.PI / 2).multiply(lies),
          }
        : { at: ON_TOP.clone().applyMatrix4(this.rest), turn: turn(Y, heading + 0.1).multiply(lies) }
      const lift = own ? new THREE.Vector3(0, 0.06, 0) : new THREE.Vector3(0, 0.012, 0.09).applyQuaternion(turn(Y, heading))
      this.tapes.push({ id, mesh, home, lift, way: music.get().tape === id ? 1 : 0 })
      this.root.add(mesh)
    })

    extras.add(this.root)
    this.root.updateWorldMatrix(true, true)
    // The room may be in the middle of a hop, but not at the moment it is made.
    this.restInverse.copy(node.matrixWorld).invert()
    this.release = music.handTo({ isAtWork: () => !reducedMotion() && !document.hidden })
    this.settle()
  }

  private own<T extends { dispose(): void }>(thing: T) {
    this.disposables.push(thing)
    return thing
  }

  private build() {
    const { width, height, depth, bar } = DOOR
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
      this.own(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
    const dark = this.look.paint({ color: '#232326', rough: 0.55, sheen: 0.35 })
    const well = new THREE.Mesh(
      box(width, height, 0.0004, 0, FOOT + height / 2, FRONT + 0.0002),
      this.look.paint({ color: '#0c0c0e', rough: 0.9, sheen: 0.05 })
    )
    this.body.add(well, this.door)
    this.door.position.set(0, FOOT, FRONT)
    const side = (width - bar) / 2
    for (const part of [
      box(bar, height, depth, -side, height / 2, depth / 2),
      box(bar, height, depth, side, height / 2, depth / 2),
      box(width, bar * 0.45, depth, 0, bar * 0.225, depth / 2),
      // Only the lip of it: behind this the tape goes in.
      box(width, bar, 0.003, 0, height - bar / 2, depth - 0.0015),
    ])
      this.door.add(new THREE.Mesh(part, dark))
    const pane = new THREE.Mesh(
      box(width - bar * 2, height - bar * 1.4, 0.0012, 0, height / 2 - bar * 0.25, depth - 0.0016),
      this.look.paint({ color: '#30343a', rough: 0.12, clear: 0.86 })
    )
    pane.renderOrder = 3
    this.door.add(pane)
  }

  /** The shell with its label. The reels are drawn on top, as they turn. */
  private skin(faces: THREE.Texture, index: number, count: number) {
    return this.look.paint({
      color: '#ffffff',
      rough: 0.45,
      sheen: 0.4,
      patch: {
        key: 'cassette',
        uniforms: {
          uFaces: { value: faces },
          uCell: { value: new THREE.Vector2(count - 1 - index, 1 / count) },
          uTurning: this.turning,
        },
        head: /* glsl */ `
          uniform sampler2D uFaces;
          uniform vec2 uCell;
          uniform float uTurning;`,
        body: /* glsl */ `
          {
            vec2 own = vOwn.xy;
            if (vOwnNormal.z < 0.0) own.x = -own.x;
            vec2 at = clamp(own / vec2(${WIDTH}, ${HEIGHT}) + 0.5, 0.004, 0.996);
            vec3 shell = texture2D(uFaces, vec2(0.012, (0.02 + uCell.x) * uCell.y)).rgb;
            vec3 face = texture2D(uFaces, vec2(at.x, (at.y + uCell.x) * uCell.y)).rgb;
            vec2 hub = vec2(abs(own.x) - 0.0212, own.y - 0.0018);
            float far = length(hub);
            float angle = atan(hub.y, own.x < 0.0 ? -hub.x : hub.x) + uTurning;
            float tooth = step(0.55, cos(angle * ${TEETH.toFixed(1)}));
            float soft = 0.0003;
            face = mix(face, vec3(0.78, 0.75, 0.68), 1.0 - smoothstep(0.0056, 0.0056 + soft, far));
            face = mix(face, vec3(0.02), (1.0 - smoothstep(0.0040, 0.0040 + soft, far)) * (1.0 - tooth * smoothstep(0.0026, 0.0026 + soft, far)));
            diffuseColor.rgb = mix(shell, face, step(0.8, abs(vOwnNormal.z)));
          }`,
      },
    })
  }

  /** Reduced motion, or nobody looking: everything is where it belongs. */
  private settle() {
    const { tape } = music.get()
    for (const cassette of this.tapes) cassette.way = cassette.id === tape ? 1 : 0
    this.open = 0
    this.opening = false
    this.place()
  }

  /** One frame. True while something is on its way. */
  step(dt: number, still: boolean) {
    if (music.isHeard()) this.turning.value -= dt * 2.4
    const wanted = music.get().tape
    const idle = this.open === 0 && this.tapes.every(({ id, way }) => way === (id === wanted ? 1 : 0))
    if (idle || still) {
      if (!idle) this.settle()
      else this.place()
      music.seated()
      return false
    }

    const others = this.tapes.filter(({ id, way }) => id !== wanted && way > 0)
    const next = this.tapes.find(({ id }) => id === wanted)
    const busy = others.some(({ way }) => way > OVER) || Boolean(next && next.way < 1)
    if (busy !== this.opening) {
      this.opening = busy
      play(busy ? 'tape-open' : 'tape-shut')
    }
    this.open = THREE.MathUtils.clamp(this.open + (dt / DOOR_SECONDS) * (busy ? 1 : -1), 0, 1)

    const far = dt / TRIP
    for (const cassette of others) {
      if (cassette.way > OVER && this.open < 1) continue
      cassette.way = Math.max(0, cassette.way - far)
    }
    if (next && next.way < 1 && others.every(({ way }) => way < CLEAR)) {
      const free = this.open === 1 && others.every(({ way }) => way < OVER)
      next.way = Math.min(next.way + far, free || next.way > OVER ? 1 : OVER)
    }
    this.place()
    return true
  }

  private place() {
    // The boombox hops and swells, and all of this is part of it.
    this.root.updateWorldMatrix(true, false)
    this.node.updateWorldMatrix(true, false)
    this.body.matrix
      .copy(this.root.matrixWorld)
      .invert()
      .multiply(this.node.matrixWorld)
      .multiply(this.restInverse)
      .multiply(this.root.matrixWorld)
      .multiply(this.rest)
    this.body.matrixWorldNeedsUpdate = true
    const ajar = smoothstep(this.open, 0, 1) * AJAR
    this.door.rotation.x = ajar
    this.door.updateMatrix()
    _door.multiplyMatrices(this.body.matrix, this.door.matrix)
    _door.decompose(_at, _doorTurn, _scale)

    for (const { mesh, way, home, lift, id } of this.tapes) {
      // In its case it cannot be seen; the one without lies in the open.
      mesh.visible = way > 0 || id === 'mixtape'
      if (!mesh.visible) continue
      if (way === 0) {
        mesh.position.copy(home.at)
        mesh.quaternion.copy(home.turn)
        continue
      }
      _in.set(0, DOOR.height / 2 - 0.0012, THICK / 2 + 0.0022)
      if (way >= OVER) {
        _in.y += 0.088 * (1 - smoothstep(way, OVER, 1))
        mesh.position.copy(_in).applyMatrix4(_door)
        mesh.quaternion.copy(_doorTurn)
        continue
      }
      _from.copy(home.at).add(lift)
      if (way <= OUT) {
        mesh.position.lerpVectors(home.at, _from, smoothstep(way, 0, OUT))
        mesh.quaternion.copy(home.turn)
        continue
      }
      // In one arc: up from the desk, and down on the door from above.
      const t = smoothstep(way, OUT, OVER)
      _in.y += 0.088
      _to.copy(_in).applyMatrix4(_door)
      _in.y += 0.05
      _over.copy(_in).applyMatrix4(_door)
      _up.copy(_from).setY(_from.y + 0.09)
      const s = 1 - t
      mesh.position
        .set(0, 0, 0)
        .addScaledVector(_from, s * s * s)
        .addScaledVector(_up, 3 * s * s * t)
        .addScaledVector(_over, 3 * s * t * t)
        .addScaledVector(_to, t * t * t)
      mesh.quaternion.slerpQuaternions(home.turn, _doorTurn, smoothstep(t, 0.05, 0.85))
    }
  }

  dispose(gl: THREE.WebGLRenderer) {
    this.release()
    this.root.removeFromParent()
    for (const thing of this.disposables) thing.dispose()
    this.look.dispose(gl)
  }
}

const _door = new THREE.Matrix4()
const _at = new THREE.Vector3()
const _scale = new THREE.Vector3()
const _doorTurn = new THREE.Quaternion()
const _in = new THREE.Vector3()
const _from = new THREE.Vector3()
const _up = new THREE.Vector3()
const _over = new THREE.Vector3()
const _to = new THREE.Vector3()

/** The colours of the cards in the cases. Not the covers. */
const LABELS: Record<TapeId, { shell: string; paper: string; ink: string; stripes: string[] }> = {
  mixtape: { shell: '#d9cfb9', paper: '#f2ede2', ink: '#24324d', stripes: ['#c8281e'] },
  joel: { shell: '#29262b', paper: '#d9472b', ink: '#fff4e6', stripes: ['#241f27', '#5a505c'] },
  supertramp: { shell: '#e9e6dc', paper: '#fbf9f2', ink: '#24324d', stripes: ['#d8432f', '#e08a2c', '#2f7a58', '#2f5ea8'] },
  chapman: { shell: '#2a1d18', paper: '#b9643f', ink: '#fff1e4', stripes: ['#e8c09c', '#1c1513'] },
  sting: { shell: '#3b3c42', paper: '#17171a', ink: '#efe9dc', stripes: ['#8d897f'] },
}

/** One face each, one above the other. */
function drawFaces(ids: TapeId[]) {
  const [w, h] = [512, 326]
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h * ids.length
  const c = canvas.getContext('2d')!
  ids.forEach((id, i) => {
    const { shell, paper, ink, stripes } = LABELS[id]
    c.save()
    c.translate(0, i * h)
    c.fillStyle = shell
    c.fillRect(0, 0, w, h)
    c.fillStyle = paper
    c.beginPath()
    c.roundRect(34, 24, w - 68, 206, 10)
    c.fill()
    stripes.forEach((colour, k) => {
      c.fillStyle = colour
      c.fillRect(34, 206 - k * 9, w - 68, 7)
    })
    c.fillStyle = ink
    c.font = `600 44px ${getComputedStyle(document.body).fontFamily}`
    c.textAlign = 'center'
    c.fillText(id === 'mixtape' ? 'mixtape #3' : TAPES[id].artist, w / 2, 76, w - 100)
    // The window, with what is wound on either side.
    c.fillStyle = '#1b1a1c'
    c.beginPath()
    c.roundRect(110, 112, w - 220, 86, 40)
    c.fill()
    c.fillStyle = '#4a3a30'
    c.beginPath()
    c.roundRect(206, 126, 100, 58, 6)
    c.fill()
    // The thicker foot, with its screws.
    c.fillStyle = 'rgba(0, 0, 0, 0.16)'
    c.beginPath()
    c.moveTo(96, h)
    c.lineTo(112, 250)
    c.lineTo(w - 112, 250)
    c.lineTo(w - 96, h)
    c.fill()
    c.fillStyle = 'rgba(0, 0, 0, 0.4)'
    for (const [x, y] of [[18, 16], [w - 18, 16], [18, h - 16], [w - 18, h - 16], [w / 2, 288]]) {
      c.beginPath()
      c.arc(x, y, 6, 0, 7)
      c.fill()
    }
    c.restore()
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
