import * as THREE from 'three'
import { Cone, SLOPE } from './coffee'
import type { Look } from './look'
import { heap, lathe, pipe, pouch, seeded, slab } from './shapes'
import { JUG, type Sim, type Stage, type Thing } from './sim'

/**
 * The things on the worktop, and what they do while somebody makes coffee.
 *
 * Measured in metres from a point on the worktop: x to the right and z towards
 * whoever stands in front of it. The Sim says what is going on; this puts it
 * into a picture and has no opinion of its own.
 */

/** Tops of the scale, and of the carafe that stands on it. */
const PLATE = 0.018
const CARAFE = 0.152
/** The point of the filter over the foot of the carafe, and the height of its rim over that. */
const POINT = CARAFE + 0.008
const RIM = 0.1

const GRINDER = new THREE.Vector3(-0.135, 0, 0.04)
/** The grinder: its jar, the burrs over it, and the top. */
const JAR = 0.068
const BURRS = 0.088
const TOP = 0.182
const WALL = 0.0315
const INNER = 0.0268
/** Half of what is cut out of the front of it, in radians. */
const GAP = 0.95
const ARM = 0.112

const KETTLE = new THREE.Vector3(0.135, 0, -0.17)
const JUG_AT = new THREE.Vector3(0.18, 0, 0.055)
/** Tip of the spout, from the foot of the gooseneck. */
const SPOUT = new THREE.Vector3(-0.128, 0.118, 0)
const BAG = new THREE.Vector3(-0.012, 0, -0.17)
const SET_ASIDE = new THREE.Vector3(0.03, 0, -0.33)
/** Where the bag goes once the beans are weighed. */
const BAG_ASIDE = new THREE.Vector3(-0.08, 0, -0.32)
const FRONT = 0.08

const { damp, lerp, smoothstep } = THREE.MathUtils

/** Something that can be picked up, with the shadow it leaves. */
class Item {
  readonly group = new THREE.Group()
  private readonly goal = { at: new THREE.Vector3(), turn: new THREE.Quaternion() }
  private readonly shadow: ReturnType<Look['shadow']>
  /** Height of what it stands on. */
  floor = 0
  /** On something that has no room for a shadow. */
  nested = false
  /** Still on its way. */
  moving = false

  constructor(parent: THREE.Object3D, look: Look, width: number, at: THREE.Vector3, turn = 0, depth = width, round = 1) {
    this.shadow = look.shadow(width, depth, round)
    parent.add(this.group, this.shadow.mesh)
    this.put(at.x, at.y, at.z, 0, turn, 0)
    this.step(0, true)
  }
  add(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.Mesh(geometry, material)
    this.group.add(mesh)
    return mesh
  }
  put(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    this.goal.at.set(x, y, z)
    this.goal.turn.setFromEuler(_turn.set(rx, ry, rz, 'YXZ'))
  }
  step(dt: number, now = false, rate = 9) {
    const { group, goal } = this
    if (now) {
      group.position.copy(goal.at)
      group.quaternion.copy(goal.turn)
    } else {
      group.position.lerp(goal.at, 1 - Math.exp(-rate * dt))
      group.quaternion.slerp(goal.turn, 1 - Math.exp(-rate * dt))
    }
    this.moving = group.position.distanceToSquared(goal.at) > 1e-8 || group.quaternion.angleTo(goal.turn) > 1e-3
    if (!this.moving) {
      group.position.copy(goal.at)
      group.quaternion.copy(goal.turn)
    }
    const { mesh, lift } = this.shadow
    mesh.position.set(group.position.x, this.floor + 0.0007, group.position.z)
    mesh.rotation.y = _turn.setFromQuaternion(group.quaternion, 'YXZ').y
    lift(Math.max(0, group.position.y - this.floor))
    mesh.visible = group.visible && !this.nested
  }
}

/** Water, or coffee, on its way down: thinner and more broken the further it falls. */
class Stream {
  readonly mesh: THREE.Mesh
  private readonly rows = 14
  private readonly round = 8

  constructor(parent: THREE.Object3D, look: Look, material: THREE.Material) {
    const geometry = look.keep(new THREE.CylinderGeometry(1, 1, 1, this.round, this.rows, true))
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    this.mesh.visible = false
    parent.add(this.mesh)
  }
  /** `push` is where it is heading as it leaves; it falls from there. */
  draw(from: THREE.Vector3, to: THREE.Vector3, push: THREE.Vector3, width: number, now: number) {
    this.mesh.visible = width > 0.0002
    if (!this.mesh.visible) return
    const { position } = this.mesh.geometry.attributes
    const n = this.round + 1
    for (let j = 0; j <= this.rows; j++) {
      const t = j / this.rows
      // Straight on at first, and then down: a parabola through both ends.
      const x = lerp(from.x, to.x, t) + push.x * t * (1 - t)
      const z = lerp(from.z, to.z, t) + push.z * t * (1 - t)
      const y = lerp(from.y, to.y, t * t * 0.75 + t * 0.25)
      const shiver = 1 + 0.13 * t * Math.sin(j * 2.1 - now * 38) + 0.1 * t * Math.sin(j * 4.7 - now * 61)
      const r = (width * shiver) / (1 + 0.55 * t)
      for (let i = 0; i < n; i++) {
        const a = (i / this.round) * Math.PI * 2
        position.setXYZ(j * n + i, x + Math.sin(a) * r, y, z + Math.cos(a) * r)
      }
    }
    position.needsUpdate = true
  }
}

/** Wisps that keep rising for as long as something is hot. */
class Steam {
  readonly mesh: THREE.Mesh
  private readonly material: THREE.ShaderMaterial
  private amount = 0

  constructor(parent: THREE.Object3D, look: Look, private readonly width: number, private readonly height: number) {
    this.material = look.keep(
      new THREE.ShaderMaterial({
        uniforms: { uNow: { value: 0 }, uAmount: { value: 0 }, uDay: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform float uNow; uniform float uAmount; uniform float uDay;
          float wisp(float x, float y, float phase) {
            float bend = sin(y * 6.0 - uNow * 2.1 + phase) * 0.15 * y + sin(y * 12.0 - uNow * 3.0 + phase * 2.0) * 0.05 * y;
            float d = (x - bend) / (0.05 + 0.15 * y);
            return exp(-d * d) * (0.55 + 0.45 * sin(y * 8.0 - uNow * 2.7 + phase * 3.0));
          }
          void main() {
            float x = vUv.x - 0.5;
            float y = vUv.y;
            float body = wisp(x + 0.05, y, 0.0) + 0.7 * wisp(x - 0.07, y, 2.4);
            float thick = clamp(body * smoothstep(0.0, 0.12, y) * pow(1.0 - y, 1.4), 0.0, 1.0) * uAmount;
            vec3 shade = mix(vec3(0.5, 0.52, 0.55), vec3(1.0), smoothstep(0.05, 0.5, thick));
            gl_FragColor = vec4(shade * mix(vec3(0.94, 0.88, 0.8), vec3(1.0), uDay), thick * 0.7);
          }`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      })
    )
    this.mesh = new THREE.Mesh(look.keep(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)), this.material)
    this.mesh.scale.set(width, height, 1)
    this.mesh.renderOrder = 6
    this.mesh.visible = false
    parent.add(this.mesh)
  }
  step(at: THREE.Vector3, amount: number, face: number, day: number, now: number, dt: number) {
    this.amount = damp(this.amount, amount, 1.6, dt)
    this.mesh.visible = this.amount > 0.02
    this.mesh.position.copy(at)
    this.mesh.rotation.y = face
    const { uNow, uAmount, uDay } = this.material.uniforms
    uNow.value = now
    uAmount.value = this.amount
    uDay.value = day
  }
}

/** What a view has to take in: a box around a point, seen from a turn to the right and a tilt from above. */
export type View = { at: [number, number, number]; size: [number, number]; turn: number; tilt: number }

const VIEWS: Record<string, View> = {
  weigh: { at: [0.0, 0.12, -0.04], size: [0.36, 0.35], turn: -8, tilt: 33 },
  bench: { at: [0.0, 0.133, -0.04], size: [0.5, 0.43], turn: -5, tilt: 34 },
  set: { at: [0.03, 0.16, 0.01], size: [0.37, 0.36], turn: 4, tilt: 30 },
  pour: { at: [0.012, 0.242, 0.0], size: [0.21, 0.185], turn: 8, tilt: 55 },
  serve: { at: [0.0, 0.15, 0.0], size: [0.27, 0.33], turn: 8, tilt: 24 },
}
export const viewFor = (stage: Stage): View => {
  if (stage === 'weigh') return VIEWS.weigh
  if (stage === 'load' || stage === 'switch' || stage === 'grind' || stage === 'heat' || stage === 'fill') return VIEWS.bench
  if (stage === 'filter' || stage === 'grounds') return VIEWS.set
  return stage === 'drain' || stage === 'done' ? VIEWS.serve : VIEWS.pour
}

export class Table {
  readonly root = new THREE.Group()
  readonly cone: Cone
  /** Way round the crank is being turned. */
  way = 1
  private crankAt = 0.6
  private shut = 1
  private now = 0
  private settled = false
  private jugLid: THREE.Mesh
  private readonly bag: Item
  private readonly cup: Item
  private readonly kettle: Item
  private readonly jug: Item
  private readonly paper: Item
  private readonly server: Item
  private readonly body: Item
  private readonly jar: Item
  private readonly door: THREE.Group
  /** Where it is cut open. */
  private readonly cuts: THREE.Mesh[] = []
  private readonly arm = new THREE.Group()
  private readonly burr: THREE.Mesh
  private readonly lever: THREE.Mesh
  private readonly lights: THREE.Mesh[] = []
  private readonly glow: THREE.MeshBasicMaterial
  private readonly filter: THREE.Mesh
  private readonly beans: THREE.InstancedMesh
  private readonly born: Float32Array
  private readonly inCup: ReturnType<typeof heap>
  private readonly inGrinder: ReturnType<typeof heap>
  private readonly dust: THREE.InstancedMesh
  private readonly powder: THREE.Mesh
  private readonly coffee: THREE.Mesh
  private readonly filling: Stream
  private readonly pouring: Stream
  private readonly dripping: Stream
  private readonly steams: Steam[]
  private readonly face: { texture: THREE.CanvasTexture; ink: CanvasRenderingContext2D | null; text: string }
  private readonly spiral: THREE.Mesh
  private readonly mark: THREE.Mesh

  constructor(private readonly look: Look) {
    const { root } = this
    const random = seeded(7)
    const black = look.paint({ color: '#1b1b1e', rough: 0.52 })
    const gloss = look.paint({ color: '#141416', rough: 0.2 })
    const steel = look.paint({ color: '#c4c5c8', rough: 0.28, metal: 1 })
    const white = look.paint({ color: '#efece4', rough: 0.24 })
    const grey = look.paint({ color: '#97999e', rough: 0.45 })
    const wood = look.paint({ color: '#5a3322', rough: 0.35 })
    const clay = look.paint({ color: '#e9e2d4', rough: 0.4, side: THREE.DoubleSide })
    const keep = <T extends THREE.BufferGeometry>(g: T) => look.keep(g)

    // ---- the scale, with its display
    const scale = new THREE.Mesh(keep(slab(0.142, PLATE, 0.152, 0.012, 0.003)), gloss)
    scale.position.z = 0.012
    const rest = look.shadow(0.142, 0.152, 0.16)
    rest.mesh.position.set(0, 0.0006, 0.012)
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 80
    this.face = { texture: look.keep(new THREE.CanvasTexture(canvas)), ink: canvas.getContext('2d'), text: '' }
    this.face.texture.colorSpace = THREE.SRGBColorSpace
    this.face.texture.anisotropy = 4
    const display = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(0.064, 0.02).rotateX(-Math.PI / 2)),
      look.keep(new THREE.MeshBasicMaterial({ map: this.face.texture, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
    )
    display.position.set(0, PLATE + 0.0004, 0.073)
    root.add(scale, rest.mesh, display)

    // ---- the cup for the beans
    this.cup = new Item(root, look, 0.072, new THREE.Vector3(0, PLATE, -0.004))
    this.cup.floor = PLATE
    this.cup.add(keep(lathe([[0, 0.002], [0.029, 0.002], [0.0335, 0.006], [0.0372, 0.046], [0.0362, 0.0472], [0.0352, 0.046], [0.0312, 0.007], [0, 0.005]])), clay)

    // ---- the bag, seen from the side with the window
    this.bag = new Item(root, look, 0.1, BAG, 0, 0.062, 0.6)
    const label = look.paint({
      color: '#19191b',
      rough: 0.55,
      side: THREE.DoubleSide,
      patch: {
        key: 'bag',
        uniforms: {},
        head: '',
        body: /* glsl */ `
          vec2 q = vec2(vOwn.x, vOwn.y - 0.085);
          float front = step(0.0, vOwnNormal.z) * step(0.004, vOwn.z);
          vec2 e = abs(q) - vec2(0.034, 0.045);
          float inside = (1.0 - smoothstep(-0.0004, 0.0004, max(e.x, e.y))) * front;
          vec3 kraft = vec3(0.4, 0.2, 0.09) * (0.94 + 0.06 * sin(vOwn.x * 2100.0 + sin(vOwn.y * 900.0)));
          // Two beans and three lines of print, as far as anybody can read from here.
          float bean = 1.0;
          for (int i = 0; i < 2; i++) {
            float s = i == 0 ? 1.0 : -1.0;
            vec2 b = q - vec2(0.0085 * s, 0.016 + 0.003 * s);
            b = mat2(0.82, 0.57 * s, -0.57 * s, 0.82) * b;
            float d = length(b / vec2(0.0075, 0.0125));
            float seam = smoothstep(0.0007, 0.0012, abs(b.x + 0.0016 * sin(b.y * 260.0)));
            bean = min(bean, max(smoothstep(0.95, 1.05, d), 1.0 - seam));
          }
          float lines = 1.0;
          for (int i = 0; i < 3; i++) {
            float wide = i == 0 ? 0.024 : i == 1 ? 0.018 : 0.011;
            float tall = i == 0 ? 0.0024 : 0.0009;
            vec2 l = abs(q - vec2(0.0, -0.012 - 0.0072 * float(i))) - vec2(wide, tall);
            lines = min(lines, step(0.0, max(l.x, l.y)));
          }
          kraft = mix(vec3(0.05, 0.03, 0.022), kraft, min(bean, lines));
          diffuseColor.rgb = mix(diffuseColor.rgb, kraft, inside);`,
      },
    })
    this.bag.add(keep(pouch(0.1, 0.185, 0.062)), label)
    this.bag.add(keep(new THREE.CircleGeometry(0.03, 20).rotateX(Math.PI / 2).translate(0, 0.004, 0)), black)

    // ---- the grinder, which can be opened to look inside
    this.body = new Item(root, look, WALL * 2, GRINDER)
    this.jar = new Item(root, look, WALL * 2, GRINDER)
    const cut = { from: GAP, to: Math.PI * 2 - GAP, n: 40 }
    const door = { from: -GAP, to: GAP, n: 16 }
    const upper: [number, number][] = [[INNER, JAR + 0.001], [WALL, JAR + 0.001], [WALL, TOP - 0.005], [WALL - 0.0015, TOP], [INNER, TOP], [INNER, BURRS + 0.012], [0.02, BURRS], [0.0165, BURRS - 0.008], [INNER, BURRS - 0.012], [INNER, JAR + 0.001]]
    const lower: [number, number][] = [[0, 0.0005], [WALL - 0.002, 0.0005], [WALL, 0.003], [WALL, JAR], [INNER, JAR], [INNER, 0.005], [0, 0.005]]
    this.body.add(keep(lathe(upper, cut)), black)
    this.jar.add(keep(lathe(lower, cut)), black)
    const ink = look.section()
    const profile = (points: [number, number][]) => keep(new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))))
    for (const side of [-1, 1]) {
      for (const [item, points] of [[this.body, upper], [this.jar, lower]] as const) {
        const face = item.add(profile(points), ink)
        // A shape lies in x and y; turn its x to where the cut is.
        face.rotation.y = side * GAP - Math.PI / 2
        this.cuts.push(face)
      }
    }
    this.door = new THREE.Group()
    const outer: [number, number][] = [[WALL + 0.0004, JAR + 0.001], [WALL + 0.0004, TOP - 0.005], [WALL - 0.001, TOP + 0.0004], [INNER, TOP + 0.0004]]
    const panel = look.paint({ color: '#1b1b1e', rough: 0.52, side: THREE.DoubleSide })
    this.door.add(new THREE.Mesh(keep(lathe(outer, door)), panel))
    this.body.group.add(this.door)
    const doorBelow = new THREE.Mesh(keep(lathe([[0.02, 0.0002], [WALL - 0.0016, 0.0002], [WALL + 0.0004, 0.003], [WALL + 0.0004, JAR]], door)), panel)
    doorBelow.name = 'door'
    this.jar.group.add(doorBelow)
    this.body.add(keep(lathe([[WALL + 0.0004, TOP - 0.016], [WALL + 0.001, TOP - 0.0155], [WALL + 0.001, TOP - 0.012], [WALL + 0.0004, TOP - 0.0115]], {})), steel)

    // The part that turns: arm, cap, shaft and burr.
    const lid = new THREE.Mesh(keep(lathe([[0, TOP], [WALL - 0.002, TOP], [WALL - 0.002, TOP + 0.004], [0.011, TOP + 0.007], [0.0075, TOP + 0.018], [0.0055, TOP + 0.02], [0, TOP + 0.02]])), steel)
    this.arm.add(lid)
    this.arm.add(new THREE.Mesh(keep(pipe([[0, TOP + 0.014, 0], [0.03, TOP + 0.017, 0], [ARM * 0.72, TOP + 0.004, 0], [ARM, TOP - 0.002, 0]], [0.0052, 0.005, 0.0046, 0.0052], { flat: 0.62 })), steel))
    this.arm.add(new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0038, 0.0038, 0.026, 12).translate(ARM, TOP + 0.01, 0)), steel))
    this.arm.add(new THREE.Mesh(keep(lathe([[0, 0], [0.008, 0.0005], [0.0165, 0.009], [0.0175, 0.016], [0.014, 0.024], [0.006, 0.0285], [0, 0.029]], { n: 24 }).translate(ARM, TOP + 0.013, 0)), wood))
    this.arm.add(new THREE.Mesh(keep(new THREE.CylinderGeometry(0.003, 0.003, TOP - BURRS, 10).translate(0, (TOP + BURRS) / 2, 0)), steel))
    this.burr = new THREE.Mesh(
      keep(lathe([[0, BURRS - 0.012], [0.0155, BURRS - 0.012], [0.0145, BURRS - 0.002], [0.007, BURRS + 0.014], [0.003, BURRS + 0.018]], { n: 48, shape: (a, y) => 0.0012 * Math.sin(a * 12 + y * 260) })),
      steel
    )
    this.arm.add(this.burr)
    this.body.group.add(this.arm)

    const grounds = look.paint({
      color: '#4a2613',
      sheen: 0.06,
      rough: 0.95,
      patch: {
        key: 'powder',
        uniforms: {},
        head: 'float crumb(vec3 p) { return fract(sin(dot(floor(p * 1400.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }',
        body: 'diffuseColor.rgb *= 0.55 + 0.9 * crumb(vOwn);',
      },
    })
    this.powder = this.jar.add(keep(lathe([[0, 0], [INNER - 0.0004, 0], [INNER - 0.0004, 0.92], [INNER * 0.5, 1.02], [0, 1.08]], { n: 32 })), grounds)
    this.dust = new THREE.InstancedMesh(keep(new THREE.TetrahedronGeometry(0.0011)), grounds, 90)
    this.dust.frustumCulled = false
    this.dust.visible = false
    root.add(this.dust)

    // ---- the white kettle, as it stands at the other end of the worktop
    this.kettle = new Item(root, look, 0.16, KETTLE, -0.5)
    this.kettle.add(keep(lathe([[0, 0], [0.079, 0], [0.081, 0.004], [0.079, 0.016], [0.07, 0.02], [0, 0.02]])), look.paint({ color: '#d9d7d0', rough: 0.4 }))
    const beak = (a: number, y: number) => {
      const off = Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))
      return 0.034 * Math.exp(-((off / 0.34) ** 2)) * smoothstep(y, 0.165, 0.236)
    }
    this.kettle.add(keep(lathe([[0, 0.0205], [0.075, 0.0205], [0.079, 0.027], [0.0785, 0.09], [0.0755, 0.14], [0.072, 0.185], [0.07, 0.2], [0.068, 0.215], [0.064, 0.227], [0.06, 0.234], [0.052, 0.237], [0, 0.238]], { n: 64, shape: beak })), white)
    this.kettle.add(keep(lathe([[0, 0.238], [0.05, 0.238], [0.051, 0.243], [0.044, 0.249], [0, 0.251]])), grey)
    this.kettle.add(keep(pipe([[-0.05, 0.241, 0], [-0.084, 0.237, 0], [-0.107, 0.214, 0], [-0.111, 0.17, 0], [-0.109, 0.11, 0], [-0.098, 0.074, 0], [-0.074, 0.063, 0]], [0.0135, 0.0135, 0.013, 0.012, 0.012, 0.0125, 0.013], { flat: 0.5, n: 40 })), grey)
    this.lever = this.kettle.add(keep(slab(0.016, 0.007, 0.02, 0.003, 0.0015).translate(-0.008, 0, 0)), grey)
    this.lever.position.set(-0.078, 0.028, 0)
    this.glow = look.keep(new THREE.MeshBasicMaterial({ color: '#5ea2ff', toneMapped: false }))
    for (const side of [-1, 1]) {
      const light = this.kettle.add(keep(new THREE.PlaneGeometry(0.011, 0.055, 1, 1)), this.glow)
      light.position.set(0, 0.105, side * 0.0787)
      light.rotation.set(-side * 0.035, side < 0 ? Math.PI : 0, 0)
      this.lights.push(light)
    }

    // ---- the gooseneck
    this.jug = new Item(root, look, 0.1, JUG_AT, -0.55)
    this.jug.add(keep(lathe([[0, 0], [0.049, 0], [0.0515, 0.004], [0.0505, 0.02], [0.043, 0.088], [0.0415, 0.094], [0.039, 0.0945], [0.037, 0.092], [0.044, 0.02], [0.04, 0.006], [0, 0.005]])), black)
    this.jug.add(
      keep(pipe([[-0.044, 0.024, 0], [-0.068, 0.026, 0], [-0.084, 0.052, 0], [-0.091, 0.088, 0], [-0.106, 0.113, 0], [SPOUT.x, SPOUT.y, 0]], [0.0105, 0.0085, 0.007, 0.0058, 0.005, 0.0046], { n: 44 })),
      black
    )
    this.jug.add(keep(pipe([[0.041, 0.089, 0], [0.066, 0.094, 0], [0.083, 0.083, 0], [0.085, 0.055, 0], [0.077, 0.03, 0]], [0.0068, 0.0072, 0.0075, 0.0072, 0.006], { flat: 0.7 })), black)
    this.jugLid = this.jug.add(keep(lathe([[0, 0.094], [0.0415, 0.0935], [0.042, 0.0965], [0.03, 0.1015], [0.006, 0.1035], [0.0055, 0.108], [0.0095, 0.111], [0.0095, 0.117], [0.006, 0.12], [0, 0.1205]])), black)

    // ---- carafe, dripper and paper
    this.server = new Item(root, look, 0.1, SET_ASIDE)
    const { group } = this.server
    this.coffee = new THREE.Mesh(
      keep(lathe([[0, 0], [0.0466, 0], [0.0478, 0.04], [0.0478, 0.985], [0.0472, 1], [0, 1]], { n: 48 })),
      look.paint({ color: '#2a0f05', sheen: 0.06, rough: 0.08 })
    )
    this.coffee.position.y = 0.0065
    group.add(this.coffee)
    const glass = look.paint({ color: '#cfdcdf', rough: 0.05, clear: 0.88, side: THREE.DoubleSide })
    const bottle = new THREE.Mesh(
      keep(lathe([[0, 0.002], [0.045, 0.002], [0.0495, 0.007], [0.05, 0.012], [0.05, 0.092], [0.048, 0.103], [0.0445, 0.112], [0.04, 0.1195], [0.035, 0.127], [0.031, 0.1335], [0.029, 0.139], [0.0286, 0.1435], [0.0295, 0.148], [0.0325, CARAFE], [0.0315, CARAFE + 0.001]], { n: 56 })),
      glass
    )
    bottle.renderOrder = 2
    group.add(bottle)
    const set = new THREE.Group()
    set.position.y = POINT
    group.add(set)
    set.add(
      new THREE.Mesh(
        keep(
          lathe([[0.007, -0.03], [0.0135, -0.03], [0.0145, -0.008], [0.039, -0.007], [0.0405, -0.0055], [0.0405, -0.0035], [0.039, -0.002], [0.017, 0], [0.0165, 0.008],
            [RIM * SLOPE + 0.0062, RIM - 0.001], [RIM * SLOPE + 0.0076, RIM], [RIM * SLOPE + 0.0072, RIM + 0.002], [RIM * SLOPE + 0.0028, RIM + 0.002], [0.007, 0.004], [0.007, -0.03]], { n: 64 })
        ),
        look.paint({ color: '#1d1d20', rough: 0.34 })
      )
    )
    this.cone = new Cone(look)
    set.add(this.cone.group)

    const paper = look.paint({ color: '#f3efe6', rough: 0.95, side: THREE.DoubleSide, patch: { ...Cone.PAPER, uniforms: this.cone.stains } })
    this.paper = new Item(root, look, 0.1, new THREE.Vector3(-0.108, 0.05, -0.03), 0, 0.012, 0.4)
    const wave = (a: number, y: number) => 0.0011 * smoothstep(y, 0.09, 0.113) * (Math.sin(a * 3 + 1) + 0.6 * Math.sin(a * 7))
    this.filter = this.paper.add(keep(lathe([[0.0012, 0.0021], [0.04, 0.0693], [0.055, 0.0953], [0.0655, 0.1135]], { n: 64, shape: wave })), paper)
    // The seam that is folded over before it goes in.
    const seam = this.paper.add(keep(new THREE.PlaneGeometry(0.009, 0.112).translate(0, 0.062, 0)), paper)
    seam.name = 'seam'

    // ---- the beans
    const bean = new THREE.SphereGeometry(1, 10, 7)
    bean.scale(0.0052, 0.0031, 0.0037)
    this.beans = new THREE.InstancedMesh(
      keep(bean),
      look.paint({
        color: '#ffffff',
        rough: 0.4,
        patch: {
          key: 'bean',
          uniforms: {},
          head: '',
          body: /* glsl */ `
            float crease = step(0.0, vOwn.y) * (1.0 - smoothstep(0.0002, 0.0007, abs(vOwn.z + 0.0004 * sin(vOwn.x * 700.0))));
            diffuseColor.rgb *= mix(1.0, 0.25, crease);`,
        },
      }),
      360
    )
    this.beans.frustumCulled = false
    const tint = new THREE.Color()
    for (let i = 0; i < 360; i++) this.beans.setColorAt(i, tint.setHSL(0.055 + 0.012 * random(), 0.5 + 0.12 * random(), 0.12 + 0.05 * random()))
    this.beans.count = 0
    root.add(this.beans)
    this.born = new Float32Array(360).fill(-1)
    this.inCup = heap(360, 0.0325, 0.0095, 3.9e-7, random)
    this.inGrinder = heap(360, INNER, 0.0095, 3.9e-7, random)

    // ---- how to go round, drawn on the coffee
    const spiral: [number, number, number][] = []
    for (let i = 0; i <= 90; i++) {
      const t = i / 90
      const a = Math.sqrt(t) * Math.PI * 2 * 3
      const r = 0.029 * Math.sqrt(t)
      spiral.push([Math.sin(a) * r, 0, Math.cos(a) * r])
    }
    const red = look.keep(new THREE.MeshBasicMaterial({ color: '#ff6a4a', toneMapped: false, transparent: true, depthWrite: false }))
    this.spiral = new THREE.Mesh(keep(pipe(spiral, [0.0004, 0.0004], { n: 200, round: 5, flat: 1 })), red)
    this.mark = new THREE.Mesh(keep(new THREE.RingGeometry(0.0042, 0.0053, 32).rotateX(-Math.PI / 2)), red.clone())
    look.keep(this.mark.material as THREE.Material)
    for (const mesh of [this.spiral, this.mark]) {
      mesh.renderOrder = 5
      mesh.visible = false
      root.add(mesh)
    }

    // ---- what flows and what rises
    const clearWater = look.paint({ color: '#dfeaed', rough: 0.05, clear: 0.72 })
    this.filling = new Stream(root, look, clearWater)
    this.pouring = new Stream(root, look, clearWater)
    this.dripping = new Stream(root, look, look.paint({ color: '#35150a', sheen: 0.06, rough: 0.1 }))
    this.steams = [new Steam(root, look, 0.1, 0.17), new Steam(root, look, 0.13, 0.16), new Steam(root, look, 0.1, 0.15)]
  }

  /** Geometry and materials belong to the Look; these have a little of their own. */
  dispose() {
    this.beans.dispose()
    this.dust.dispose()
  }

  /** Everything back to where it was, for another one. */
  reset() {
    this.born.fill(-1)
    this.beans.count = 0
    this.face.text = ''
  }

  /** Somewhere in the scene, for the pointer: a box around what is to be touched. */
  reach(thing: Thing): THREE.Box3 | null {
    const around = (item: Item, r: number, height: number) => {
      const { x, y, z } = item.group.position
      return _box.set(_a.set(x - r, y, z - r * 0.7), _b.set(x + r, y + height, z + r * 0.7)).clone()
    }
    // Where it stands, not where it is held: a second tap finds it in the same place.
    if (thing === 'bag') return new THREE.Box3(_a.set(BAG.x - 0.055, 0, BAG.z - 0.03), _b.set(BAG.x + 0.055, 0.2, BAG.z + 0.03))
    if (thing === 'cup') return around(this.cup, 0.038, 0.047)
    if (thing === 'kettle') return around(this.kettle, 0.08, 0.235)
    if (thing === 'paper') return around(this.paper, 0.06, 0.11)
    if (thing === 'jar') return around(this.jar, 0.036, JAR)
    if (thing === 'crank') return new THREE.Box3(_a.set(GRINDER.x - ARM, TOP - 0.03, GRINDER.z - ARM), _b.set(GRINDER.x + ARM, TOP + 0.03, GRINDER.z + ARM))
    if (thing === 'pour') {
      return new THREE.Box3(_a.set(-0.066, PLATE + POINT + 0.03, -0.066), _b.set(0.066, PLATE + POINT + RIM, 0.066))
    }
    return null
  }
  /** Where something is carried to, for turning a drag into how far along it is. */
  target(thing: Thing) {
    if (thing === 'cup') return new THREE.Vector3(GRINDER.x, TOP + 0.05, GRINDER.z)
    return new THREE.Vector3(0, PLATE + POINT + RIM, 0)
  }
  /** The middle of the crank, and the plane its knob goes round in. */
  get axle() {
    return new THREE.Vector3(GRINDER.x, TOP + 0.02, GRINDER.z)
  }
  /** The surface the water falls on, in the middle of the cone. */
  get surface() {
    return new THREE.Vector3(0, PLATE + POINT + this.cone.surface, 0)
  }
  /** Angle of the arm, clockwise from the right, as the pointer sees it. */
  get armAngle() {
    return this.crankAt
  }

  update(sim: Sim, dt: number, { eye, day, still }: { eye: THREE.Vector3; day: number; still: boolean }) {
    const now = (this.now += dt)
    const { stage } = sim
    const first = !this.settled
    this.settled = true
    // Nobody has done anything for a while: it all comes to rest, and so does the graphics card.
    const asleep = sim.since > 45
    const past = (...stages: Stage[]) => stages.includes(stage)
    const weighing = stage === 'weigh'
    const brewing = past('bloom', 'rest', 'first', 'second', 'drain', 'done')

    this.write(sim, weighing, brewing)

    // ---- bag and beans
    const { bag, cup } = this
    if (weighing) {
      const t = smoothstep(sim.tilt, 0, 0.35)
      const over = lerp(0, 0.35, smoothstep(sim.tilt, 0.3, 1))
      const shake = sim.isHeld('bag') && !still ? 0.02 * Math.sin(now * 31) : 0
      bag.put(BAG.x * (1 - t) + 0.002, 0.175 * t, lerp(BAG.z, -0.176 - 0.02 * over, t), t * (1.62 + over) + shake, 0, shake * 0.6)
    } else bag.put(BAG_ASIDE.x, 0, BAG_ASIDE.z, 0, 0.3)
    bag.step(dt, first, weighing ? 16 : 7)

    cup.floor = weighing || (stage === 'load' && sim.carry < 0.05) ? PLATE : 0
    if (weighing) cup.put(0, PLATE, -0.004)
    else if (stage === 'load') {
      const t = sim.carry * sim.carry * (3 - 2 * sim.carry)
      const tip = smoothstep(sim.tip, 0, 0.35) - smoothstep(sim.tip, 0.85, 1)
      cup.put(lerp(0, GRINDER.x + 0.055, t), PLATE + (TOP + 0.035 - PLATE) * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5), lerp(-0.004, GRINDER.z, t), 0, 0, tip * 1.95)
    } else cup.put(-0.225, 0, FRONT)
    cup.step(dt, first, stage === 'load' ? 22 : 7)
    this.pack(sim, now)

    // ---- the grinder
    const loading = stage === 'load' || (stage === 'switch' && sim.since < 0.25)
    const open = past('load', 'switch', 'grind') ? 1 : 0
    this.shut = damp(this.shut, 1 - open, 5, dt)
    const slid = 1 - this.shut
    for (const face of this.cuts) face.visible = slid > 0.01
    // The front is slid round to the back, like a screen.
    this.door.rotation.y = slid * Math.PI
    const below = this.jar.group.getObjectByName('door')
    if (below) below.rotation.y = slid * Math.PI
    const lift = loading ? smoothstep(sim.stage === 'load' ? sim.carry : 0, 0.15, 0.7) : 0
    this.arm.position.y = damp(this.arm.position.y, lift * 0.085, 9, dt)
    this.arm.position.z = damp(this.arm.position.z, -lift * 0.085, 9, dt)
    this.crankAt += this.way * sim.spin * dt
    this.arm.rotation.y = -this.crankAt
    this.arm.updateMatrixWorld()
    // Resistance, which one sees in the hand.
    const judder = still ? 0 : Math.min(1, sim.spin / 6) * (stage === 'grind' ? 1 : 0)
    const apart = brewing || stage === 'grounds'
    if (apart || stage === 'filter') this.body.put(-0.3, -JAR, 0.07)
    else this.body.put(GRINDER.x + judder * 0.0009 * Math.sin(now * 53), 0, GRINDER.z + judder * 0.0009 * Math.cos(now * 47))
    this.body.floor = 0
    this.body.step(dt, first, 8)
    const { jar } = this
    if (stage === 'grounds') {
      const t = sim.carry * sim.carry * (3 - 2 * sim.carry)
      const tip = smoothstep(sim.tip, 0, 0.35) - smoothstep(sim.tip, 0.88, 1)
      const knock = sim.tip > 0.5 && sim.tip < 0.85 && !still ? 0.004 * Math.abs(Math.sin(now * 24)) : 0
      jar.put(lerp(GRINDER.x, -0.075, t), (PLATE + POINT + RIM + 0.028) * Math.sin(t * Math.PI * 0.5) + knock, lerp(GRINDER.z, 0, t), 0, 0, -tip * 2.05)
    } else jar.put(GRINDER.x, 0, GRINDER.z)
    jar.step(dt, first, stage === 'grounds' ? 22 : 7)
    const left = brewing ? 0 : stage === 'grounds' ? 1 - smoothstep(sim.tip, 0.25, 0.9) : 1
    const high = ((sim.weight * 2.65e-6) / (Math.PI * INNER * INNER)) * sim.ground * left
    this.powder.visible = high > 0.0005
    this.powder.position.y = 0.0052
    this.powder.scale.y = Math.max(0.0001, Math.min(JAR - 0.008, high))
    this.crumbs(sim, now, still)

    // ---- the kettle, and the water into the gooseneck
    const { kettle, jug } = this
    const { lean } = sim
    if (stage === 'fill' && (sim.isHeld('kettle') || lean > 0)) {
      const up = smoothstep(lean, 0, 0.45)
      const over = smoothstep(lean, 0.3, 1)
      kettle.put(lerp(KETTLE.x, 0.012, up), 0.135 * up, lerp(KETTLE.z, JUG_AT.z, up), 0, lerp(-0.5, 0, up), -over * 0.82)
    } else kettle.put(KETTLE.x + (sim.heating && sim.temperature > 85 && !still ? 0.0004 * Math.sin(now * 70) : 0), 0, KETTLE.z, 0, -0.5)
    kettle.step(dt, first, 8)
    this.lever.rotation.z = damp(this.lever.rotation.z, sim.heating ? -0.42 : 0.12, 22, dt)
    for (const light of this.lights) light.visible = sim.heating
    this.glow.color.set('#5ea2ff').multiplyScalar(still ? 1 : 0.94 + 0.06 * Math.sin(now * 5))

    const filling = stage === 'fill' && (sim.isHeld('kettle') || lean > 0.02 || sim.jug > 0)
    const lidUp = filling ? 1 : 0
    this.jugLid.position.x = damp(this.jugLid.position.x, lidUp * 0.05, 8, dt)
    this.jugLid.position.y = damp(this.jugLid.position.y, lidUp * 0.075, 8, dt)
    this.jugLid.rotation.z = damp(this.jugLid.rotation.z, -lidUp * 0.9, 8, dt)

    // ---- carafe, dripper and filter
    const { server, paper } = this
    const there = brewing || past('filter', 'grounds')
    server.floor = there && server.group.position.z > -0.06 ? PLATE : 0
    if (there) {
      const off = Math.hypot(server.group.position.x, server.group.position.z) / SET_ASIDE.length()
      server.put(0, PLATE + 0.3 * smoothstep(off, 0.03, 0.5), 0)
    } else server.put(SET_ASIDE.x, 0, SET_ASIDE.z)
    server.step(dt, first, 6)
    const placed = brewing || stage === 'grounds'
    const opened = placed ? 1 : stage === 'filter' ? smoothstep(sim.carry, 0.35, 1) * 0.55 + smoothstep(sim.tip, 0, 0.6) * 0.45 : 0
    const inPlace = PLATE + POINT + 0.0008
    if (placed) paper.put(0, inPlace, 0)
    else if (stage === 'filter') {
      const t = sim.carry
      const hover = sim.isHeld('paper') || still || asleep ? 0 : 0.003 * Math.sin(now * 2.4)
      const above = inPlace + 0.1
      paper.put(lerp(-0.108, 0, t), sim.tip ? lerp(above, inPlace, smoothstep(sim.tip, 0.1, 0.8)) : lerp(0.115 + hover, above, t), lerp(-0.03, 0, t))
    }
    paper.group.visible = placed || stage === 'filter'
    paper.nested = placed
    paper.step(dt, first, stage === 'filter' ? 14 : 20)
    this.filter.scale.z = Math.max(0.05, opened)
    const seam = paper.group.getObjectByName('seam')
    if (seam) {
      seam.position.set(0.002, 0, -0.0012 - 0.004 * opened)
      seam.rotation.z = -Math.PI / 6 + 0.02
      seam.visible = opened < 0.3
    }

    const poured = stage === 'grounds' ? smoothstep(sim.tip, 0.28, 0.9) : brewing ? 1 : 0
    this.cone.update(sim, poured, now)
    const pool = (sim.coffee * 1e-6) / (Math.PI * 0.0475 * 0.0475)
    this.coffee.visible = sim.coffee > 0.5
    this.coffee.scale.y = Math.max(0.0008, pool)

    // ---- the pour
    const hand = past('bloom', 'first', 'second')
    let spoutLean = 0
    if (hand) {
      const tilt = 0.12 + 0.4 * smoothstep(sim.flow, 0, 14) + (sim.isHeld('pour') ? 0.1 : 0)
      spoutLean = tilt
      const [x, z] = [sim.at.x / 100, sim.at.y / 100]
      const breath = still || asleep || sim.flow ? 0 : 0.0016 * Math.sin(now * 1.7)
      // Held so that the spout, not the foot, is where it should be.
      _a.copy(SPOUT).applyAxisAngle(_z, tilt)
      const rim = PLATE + POINT + RIM + 0.078
      jug.put(x + 0.019 - _a.x, rim - _a.y + breath, z - 0.004, 0, 0, tilt)
    } else jug.put(JUG_AT.x + (brewing ? 0.012 : 0), 0, JUG_AT.z, 0, -0.55)
    jug.step(dt, first, hand ? 13 : 6)
    jug.group.updateMatrixWorld()

    // The way to go round, until it has been gone; and where the water will land.
    const { y: top } = this.surface
    const shown = hand ? (stage === 'second' ? 0 : 1 - smoothstep(sim.water - (stage === 'first' ? sim.bloomed : 0), 8, 45)) : 0
    this.spiral.visible = shown > 0.01
    this.spiral.position.set(0, top + 0.0016, 0)
    ;(this.spiral.material as THREE.MeshBasicMaterial).opacity = 0.6 * shown
    this.mark.visible = hand
    this.mark.position.set(sim.at.x / 100, top + 0.0022, sim.at.y / 100)
    ;(this.mark.material as THREE.MeshBasicMaterial).opacity = sim.flow ? 0.25 : 1

    const heavy = sim.stage === 'fill' && lean > 0.6 && sim.jug < JUG
    kettle.group.updateMatrixWorld()
    const mouth = this.root.worldToLocal(kettle.group.localToWorld(_a.set(0.096, 0.236, 0)))
    this.filling.draw(mouth, _b.set(JUG_AT.x - 0.002, 0.03 + 0.055 * (sim.jug / JUG), JUG_AT.z), _c.set(0.03, 0, 0), heavy ? 0.0048 : 0, now)

    const tip = this.root.worldToLocal(jug.group.localToWorld(_a.set(SPOUT.x - 0.001, SPOUT.y + 0.0006, 0)))
    const wide = Math.sqrt(sim.flow) * 0.00048
    this.pouring.draw(tip, _b.set(sim.at.x / 100, this.surface.y - 0.001, sim.at.y / 100), _c.set(-0.022 - spoutLean * 0.004, 0, 0), wide, now)
    const out = Math.min(1, sim.standing / 25)
    this.dripping.draw(_a.set(0, PLATE + POINT - 0.028, 0), _b.set(0, PLATE + 0.007 + pool, 0), _c.set(0, 0, 0), sim.standing > 1.5 ? 0.0009 + 0.0011 * out : 0, now)

    // ---- steam, always turned to whoever looks
    const steam = (i: number, at: THREE.Vector3, amount: number) =>
      this.steams[i].step(at, still || asleep ? 0 : amount, Math.atan2(eye.x - at.x, eye.z - at.z), day, now, dt)
    const hot = smoothstep(sim.temperature, 70, 98)
    steam(0, _a.set(kettle.group.position.x + 0.07, kettle.group.position.y + 0.235, kettle.group.position.z + 0.035), past('grind', 'heat', 'fill') ? hot * (sim.heating ? 1 : 0.55) : 0)
    steam(1, _a.set(0, PLATE + POINT + 0.085, 0), brewing && sim.water > 5 ? (stage === 'done' ? 0.25 : 0.6) : 0)
    steam(2, _a.copy(tip).setY(tip.y + 0.004), hand && !sim.flow ? 0.45 : 0)
  }

  /** Something is still on its way to where it belongs, or in the air. */
  get restless() {
    const items = [this.bag, this.cup, this.kettle, this.jug, this.paper, this.server, this.body, this.jar]
    return items.some((item) => item.moving) || this.steams.some(({ mesh }) => mesh.visible) || this.falling
  }
  private falling = false

  private pack(sim: Sim, now: number) {
    const { beans, born, inCup, inGrinder } = this
    const n = Math.min(360, sim.poured)
    beans.count = n
    if (!n) return
    const inside = sim.stage === 'weigh' || sim.stage === 'load'
    const last = this.falling
    this.falling = false
    // They go down as they are ground, and the last ones are gone first.
    const deepest = inGrinder[Math.max(0, n - 1)].y
    const sunk = sim.ground * (deepest + 0.004)
    const { group: bag } = this.bag
    const { group: cup } = this.cup
    if (inside || sim.stage === 'grind' || sim.stage === 'switch' || last) {
      for (let i = 0; i < n; i++) {
        if (born[i] < 0) {
          born[i] = now + 0.05 * (i % 5) * (i > 3 ? 0.25 : 0)
          _bag.set(Math.sin(i * 2.4) * 0.016, 0.182, 0.004)
        }
        const into = sim.stage === 'load' ? smoothstep(sim.tip, 0.22 + (0.45 * (n - i)) / n, 0.42 + (0.45 * (n - i)) / n) : inside ? 0 : 1
        const a = inCup[i]
        const b = inGrinder[i]
        _q.setFromEuler(a.turn)
        _a.set(a.x, a.y + 0.006, a.z).applyQuaternion(cup.quaternion).add(cup.position)
        _s.setScalar(1)
        const t = (now - born[i]) / 0.34
        if (t < 1) {
          // Out of the bag and down, with a last little hop.
          this.falling = true
          _b.set(Math.sin(i * 2.4) * 0.018, 0.178, 0.006).applyQuaternion(bag.quaternion).add(bag.position)
          const u = Math.max(0, t)
          _a.set(lerp(_b.x, _a.x, u), lerp(_b.y, _a.y, u * u), lerp(_b.z, _a.z, u))
          _q.multiply(_q2.setFromAxisAngle(_z, (1 - u) * (5 + (i % 7))))
          if (t < 0) _s.setScalar(0)
        } else if (t < 1.5) {
          this.falling = true
          _a.y += 0.006 * Math.sin((t - 1) * 2 * Math.PI) * ((i % 3) / 2)
        }
        if (into > 0) {
          const y = BURRS + 0.006 + b.y - sunk
          _b.set(GRINDER.x + b.x, y, GRINDER.z + b.z)
          _a.set(lerp(_a.x, _b.x, into), lerp(_a.y, _b.y, into * into), lerp(_a.z, _b.z, into))
          // Crushed between the burrs, or in the way of them.
          const near = Math.hypot(b.x, b.z)
          if (into === 1 && (y < BURRS + 0.004 || near < 0.006)) _s.setScalar(0)
          if (into === 1) _q.setFromEuler(b.turn)
        }
        beans.setMatrixAt(i, _m.compose(_a, _q, _s))
      }
      beans.instanceMatrix.needsUpdate = true
    }
    beans.visible = sim.ground < 1
  }

  /** Grounds on their way down: out of the burrs, and later into the filter. */
  private crumbs(sim: Sim, now: number, still: boolean) {
    const { dust } = this
    const milling = sim.stage === 'grind' && sim.spin > 0.4
    const tipping = sim.stage === 'grounds' && sim.tip > 0.25 && sim.tip < 0.92
    dust.visible = (milling || tipping) && !(still && milling && sim.spin < 1)
    if (!dust.visible) return
    const many = milling ? Math.round(18 + 7 * sim.spin) : 90
    dust.count = Math.min(90, many)
    const floor = 0.006 + this.powder.scale.y
    for (let i = 0; i < dust.count; i++) {
      const own = ((i * 0.618034) % 1) * 6.283
      const t = (now * (milling ? 4.2 : 3) + i * 0.37) % 1
      if (milling) {
        const r = 0.0165 + 0.004 * Math.sin(i * 9.1)
        _a.set(GRINDER.x + Math.sin(own) * r * (1 - 0.3 * t), lerp(BURRS - 0.012, floor, t * t), GRINDER.z + Math.cos(own) * r * (1 - 0.3 * t))
      } else {
        const { group } = this.jar
        _b.set(0.02 + 0.006 * Math.sin(own), JAR, 0.014 * Math.sin(i * 2.3)).applyQuaternion(group.quaternion).add(group.position)
        const r = 0.028 * Math.sqrt((i * 0.754877) % 1)
        _a.set(lerp(_b.x, Math.sin(own) * r, t), lerp(_b.y, this.surface.y, t * t), lerp(_b.z, Math.cos(own) * r, t))
      }
      _q.setFromEuler(_turn.set(i + now * 9, i * 2, 0))
      dust.setMatrixAt(i, _m.compose(_a, _q, _s.setScalar(0.7 + 0.6 * ((i * 0.3819) % 1) + (milling ? 0 : 0.5))))
    }
    dust.instanceMatrix.needsUpdate = true
  }

  /** The figures on the scale, as its own light. */
  private write(sim: Sim, weighing: boolean, brewing: boolean) {
    const { ink, texture } = this.face
    if (!ink) return
    const text = weighing || brewing ? `${(Math.round(sim.shown * 10) / 10 + 0).toFixed(1).replace('-0.0', '0.0')}` : '0.0'
    if (text === this.face.text) return
    this.face.text = text
    ink.clearRect(0, 0, 256, 80)
    ink.fillStyle = '#fff6e4'
    ink.font = '600 66px ui-monospace, "SF Mono", Menlo, Consolas, monospace'
    ink.textAlign = 'right'
    ink.textBaseline = 'middle'
    ink.fillText(text, 212, 43)
    ink.font = '600 46px ui-monospace, "SF Mono", Menlo, Consolas, monospace'
    ink.fillText('g', 248, 50)
    texture.needsUpdate = true
  }
}

const _turn = new THREE.Euler()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _bag = new THREE.Vector3()
const _s = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _m = new THREE.Matrix4()
const _box = new THREE.Box3()
const _z = new THREE.Vector3(0, 0, 1)
