import * as THREE from 'three'
import type { Lightmaps } from '../apartment/lightmaps'
import { PACKED_RANGE } from '../apartment/lightmaps'
import { createMaterial, type RoomUniforms } from '../apartment/materials'

/**
 * Light for things that were not there when the light was baked.
 *
 * The room has no lamps in it, only the lightmap. But the lightmap knows what
 * reaches this corner from every side: the worktop holds the light that comes
 * from above, the wall behind it the light that comes from the kitchen, and so
 * on. So a few places in the atlas are looked up once, and from then on a prop
 * facing any way reads its light from surfaces facing the same way. It follows
 * the lamps and the time of day by itself, because the atlas does.
 */

/** Samples per direction: one alone may lie behind something. */
const EACH = 3
/** Room directions a prop can face, and the ray that finds a surface facing the same way. */
const SIDES = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, -1, 0),
]

export type Paint = {
  color: THREE.ColorRepresentation
  rough?: number
  metal?: number
  side?: THREE.Side
  /** Below 1 the light behind shows through, less so at a glancing angle. */
  clear?: number
  /** How much of the room's glimmer on black things it takes; wet coffee stays dark. */
  sheen?: number
  /** Own code: `head` is declarations, `body` runs once diffuseColor is known. */
  patch?: { key: string; head: string; body: string; normal?: string; uniforms: Record<string, THREE.IUniform> }
}

const glsl = (packed: boolean) => /* glsl */ `
  uniform sampler2D uAtlas;
  uniform mat3 uTop;
  uniform vec2 uSides[${SIDES.length * EACH}];
  uniform float uWorktop;
  varying vec3 vLight;
  varying vec3 vOwn;
  varying vec3 vOwnNormal;
  vec3 atlas(vec2 at) {
    vec3 t = textureLod(uAtlas, at, 0.0).rgb;
    return ${packed ? `t * t * t * ${PACKED_RANGE.toFixed(1)}` : 't'};
  }
  vec3 side(int i) {
    return (atlas(uSides[i * ${EACH}]) + atlas(uSides[i * ${EACH} + 1]) + atlas(uSides[i * ${EACH} + 2])) / ${EACH}.0;
  }
`

export class Look {
  private readonly uniforms
  private readonly disposables: { dispose(): void }[] = []
  private readonly blob = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  private readonly packed: boolean

  constructor(
    private readonly room: RoomUniforms,
    maps: Lightmaps,
    root: THREE.Object3D,
    /** The middle of where things stand, on the worktop. */
    at: THREE.Vector3,
    /**
     * What falls on that spot falls everywhere, for things that travel over
     * places where something baked stands: under it the worktop is black.
     */
    private readonly even = false
  ) {
    this.packed = maps.packed
    this.uniforms = {
      uAtlas: { value: maps.target.texture },
      uTop: { value: new THREE.Matrix3() },
      uSides: { value: [] as THREE.Vector2[] },
      uWorktop: { value: at.y },
    }
    this.survey(root, at)
    this.disposables.push(this.blob)
  }

  private survey(root: THREE.Object3D, at: THREE.Vector3) {
    const solid: THREE.Mesh[] = []
    root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry.attributes.uv1 && o.visible) solid.push(o)
    })
    const ray = new THREE.Raycaster()
    const toWorld = root.matrixWorld
    const turn = new THREE.Matrix3().setFromMatrix4(toWorld)
    const scale = toWorld.getMaxScaleOnAxis()
    const look = (from: THREE.Vector3, way: THREE.Vector3) => {
      ray.set(from.clone().applyMatrix4(toWorld), way.clone().applyMatrix3(turn).normalize())
      ray.far = 6 * scale
      return ray.intersectObjects(solid, false).find((hit) => {
        if (!hit.uv1 || !hit.face) return false
        const facing = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
        return facing.dot(ray.ray.direction) < -0.8
      })?.uv1
    }

    // The worktop is flat, and so is its place in the atlas: three points give
    // the way from one to the other.
    const [dx, dz] = [0.16, 0.1]
    const spots = [new THREE.Vector2(at.x, at.z), new THREE.Vector2(at.x + dx, at.z), new THREE.Vector2(at.x, at.z + dz)]
    const [o, a, b] = spots.map((p) => look(new THREE.Vector3(p.x, at.y + 0.02, p.y), new THREE.Vector3(0, -1, 0)))
    if (o && this.even) this.uniforms.uTop.value.set(0, 0, o.x, 0, 0, o.y, 0, 0, 1)
    else if (o && a && b) {
      const [ux, vx] = [(a.x - o.x) / dx, (a.y - o.y) / dx]
      const [uz, vz] = [(b.x - o.x) / dz, (b.y - o.y) / dz]
      this.uniforms.uTop.value.set(ux, uz, o.x - ux * at.x - uz * at.z, vx, vz, o.y - vx * at.x - vz * at.z, 0, 0, 1)
    }
    const centre = at.clone().setY(at.y + 0.3)
    const spread = [0, -0.14, 0.14]
    this.uniforms.uSides.value = SIDES.flatMap((facing) => {
      const found = spread.map((off, i) => {
        const from = centre.clone()
        if (facing.x) from.z += off * 0.8
        else from.x += off
        from.y += facing.y ? 0 : (i - 1) * 0.08
        return look(from, facing.clone().negate())
      })
      const any = found.find(Boolean) ?? o ?? new THREE.Vector2()
      return found.map((uv) => (uv ?? any).clone())
    })
  }

  paint({ color, rough = 0.6, metal = 0, side = THREE.FrontSide, clear, sheen = 0.5, patch }: Paint) {
    const source = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side })
    const material = createMaterial(source, this.room, { flat: 'uFlat' }, false)
    source.dispose()
    const base = material.onBeforeCompile
    material.onBeforeCompile = (shader, gl) => {
      base.call(material, shader, gl)
      Object.assign(shader.uniforms, this.uniforms, patch?.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `${glsl(this.packed)}\nvoid main() {\nvOwn = position;\nvOwnNormal = normal;`)
        .replace(
          '#include <fog_vertex>',
          `#include <fog_vertex>
          {
          vec3 n = normalize(mat3(uRoomInverse * modelMatrix) * objectNormal);
          vec3 at = (uRoomInverse * modelMatrix * vec4(transformed, 1.0)).xyz;
          vec3 above = atlas((uTop * vec3(at.xz, 1.0)).xy);
          float high = max(0.0, at.y - uWorktop);
          vec3 share = n * n;
          // Down by the worktop little gets in from the side, and what comes
          // from below is the worktop giving back what falls on it.
          float open = mix(0.5, 1.0, smoothstep(0.0, 0.07, high));
          vec3 under = mix(above * 0.55 * smoothstep(-0.005, 0.05, high), side(4), smoothstep(0.1, 0.5, high));
          vLight = share.x * side(n.x > 0.0 ? 0 : 1) * open
            + share.z * side(n.z > 0.0 ? 2 : 3) * open
            + share.y * (n.y > 0.0 ? above : under);
          // Shapes read by what is brighter and what is darker, and a baked
          // white thing shows more of that than six directions can.
          vec3 all = above * 0.35 + (side(0) + side(1) + side(2) + side(3)) * 0.1625;
          vLight *= clamp(pow(dot(vLight, vec3(1.0)) / max(1e-4, dot(all, vec3(1.0))), 0.7), 0.6, 1.4);
          }`
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('uniform vec3 uFlat;', `varying vec3 vLight;\nvarying vec3 vOwn;\nvarying vec3 vOwnNormal;\n${patch?.head ?? ''}`)
        .replace('vec3 baked = uFlat;', 'vec3 baked = vLight;')
        .replace('* black * uSheen', `* black * ${sheen.toFixed(2)} * uSheen`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${patch?.body ?? ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${patch?.normal ?? ''}`)
      if (clear !== undefined)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          float rim = pow(1.0 - saturate(abs(dot(geometryNormal, geometryViewDir))), 2.2);
          gl_FragColor.a = clamp(mix(${(1 - clear).toFixed(3)}, 0.62, rim) + min(0.35, 1.1 * dot(totalSpecular, vec3(0.33)) * uExposure), 0.0, 1.0);`
        )
    }
    if (clear !== undefined) {
      material.transparent = true
      material.depthWrite = false
    }
    material.customProgramCacheKey = () => `brew:${[this.packed, clear, sheen, patch?.key].join()}`
    this.disposables.push(material)
    return material
  }

  /**
   * What a thing takes from the worktop around its foot: dark and sharp while
   * it stands there, wider and fainter the higher it is held.
   */
  shadow(width: number, depth = width, round = 1) {
    const material = new THREE.ShaderMaterial({
      uniforms: { uHalf: { value: new THREE.Vector2(width / 2, depth / 2) }, uRound: { value: round }, uSoft: { value: 0.03 }, uDark: { value: 0.6 }, uSize: { value: new THREE.Vector2(1, 1) } },
      vertexShader: /* glsl */ `
        uniform vec2 uSize;
        varying vec2 vAt;
        void main() {
          vAt = position.xz * uSize;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec2 uHalf;
        uniform float uRound;
        uniform float uSoft;
        uniform float uDark;
        varying vec2 vAt;
        void main() {
          float corner = min(uHalf.x, uHalf.y) * uRound;
          vec2 q = abs(vAt) - uHalf + corner;
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
          // Two of them: the thin dark line of contact, and the soft one around.
          float near = exp(-max(d, 0.0) / (uSoft * 0.16)) * 0.55;
          float far = 1.0 - smoothstep(-uSoft * 0.8, uSoft * 1.5, d);
          gl_FragColor = vec4(0.05, 0.035, 0.03, uDark * max(near, far * far * 0.8));
        }`,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.disposables.push(material)
    const mesh = new THREE.Mesh(this.blob, material)
    mesh.renderOrder = 1
    mesh.raycast = () => {}
    const lift = (height: number, strength = 1) => {
      const soft = 0.026 + height * 0.55
      material.uniforms.uSoft.value = soft
      material.uniforms.uDark.value = (strength * 0.62) / (1 + height * 11)
      material.uniforms.uSize.value.set(width + soft * 4, depth + soft * 4)
      mesh.scale.set(width + soft * 4, 1, depth + soft * 4)
    }
    lift(0)
    return { mesh, lift }
  }

  /** The inside of things that are drawn cut open, as every section here is: ink, with hatching. */
  section() {
    const material = new THREE.ShaderMaterial({
      uniforms: { uInk: this.room.uInk, uHatch: this.room.uHatch },
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uInk; uniform vec3 uHatch; varying vec2 vAt;
        void main() {
          float d = (vAt.x + vAt.y) / 0.0035;
          float w = fwidth(d);
          float line = (1.0 - smoothstep(0.12, 0.12 + w, abs(fract(d) - 0.5))) * (1.0 - smoothstep(0.35, 0.8, w));
          gl_FragColor = vec4(mix(uInk, uHatch * 1.5, line), 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    this.disposables.push(material)
    return material
  }

  /** For what is lit like the worktop but is no surface: how bright that is, as `lit()` in a vertex shader. */
  get air() {
    return {
      uniforms: { uAtlas: this.uniforms.uAtlas, uTop: this.uniforms.uTop, uRoomInverse: this.room.uRoomInverse, uExposure: this.room.uExposure },
      glsl: `${glsl(this.packed)}
        uniform mat4 uRoomInverse; uniform float uExposure;
        vec3 lit() {
          vec3 at = (uRoomInverse * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 light = atlas((uTop * vec3(at.xz, 1.0)).xy) * uExposure;
          return min(vec3(1.0), light * 1.6);
        }`,
    }
  }

  keep<T extends { dispose(): void }>(thing: T) {
    this.disposables.push(thing)
    return thing
  }

  dispose(gl: THREE.WebGLRenderer) {
    for (const thing of this.disposables) {
      // three lets go of a shader's two halves when the whole is first used,
      // and somebody who leaves early has not used them all.
      if (thing instanceof THREE.Material) {
        const { programs } = gl.properties.get(thing) as { programs?: Map<string, { getUniforms(): unknown }> }
        programs?.forEach((program) => program.getUniforms())
      }
      thing.dispose()
    }
  }
}
