import * as THREE from 'three'
import { BED, CELLS, levelOf, type Sim } from './sim'
import { disc } from './shapes'
import type { Look } from './look'

/** What is in the cone: the coffee bed, the water on it, and the paper around both. */

/** Radius of the cone for a height above its point; it is as steep as a V60. */
export const SLOPE = Math.tan(THREE.MathUtils.degToRad(30))

const NOISE = /* glsl */ `
  vec2 hash2(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
  }
  float speck(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i).x, hash2(i + vec2(1, 0)).x, f.x), mix(hash2(i + vec2(0, 1)).x, hash2(i + 1.0).x, f.x), f.y);
  }
  /** Bubbles that swell and burst, each in its own time. x: how much of one, y: its shine. */
  vec2 bubbles(vec2 p, float t, float many) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    vec2 best = vec2(0.0);
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(i, j);
        vec2 h = hash2(cell + g);
        float turn = t * (0.35 + 0.4 * h.x) + h.y * 7.0;
        float life = fract(turn);
        if (hash2(cell + g + floor(turn) * 3.7).y > many) continue;
        vec2 d = f - g - 0.22 - 0.56 * h;
        float r = 0.5 * sqrt(life) * (0.45 + 0.55 * h.y);
        float q = length(d) / r;
        float skin = (1.0 - smoothstep(0.88, 1.0, q)) * (1.0 - smoothstep(0.9, 1.0, life));
        float shine = 1.0 - smoothstep(0.0, 0.35, length(d / r - vec2(-0.38, -0.42)));
        best = max(best, vec2(skin * (0.45 + 0.55 * smoothstep(0.45, 0.95, q)), skin * shine));
      }
    return best;
  }
`
const RINGS = 20
const AROUND = 56

export class Cone {
  readonly group = new THREE.Group()
  private readonly bed: THREE.Mesh
  private readonly water: THREE.Mesh
  private readonly wet: THREE.DataTexture
  private readonly pixels = new Uint8Array(CELLS * CELLS * 4)
  private revision = -1
  private shape = ''
  private readonly u = {
    uWet: { value: null as THREE.DataTexture | null },
    uGas: { value: 0 },
    uNow: { value: 0 },
    uSpan: { value: BED / 100 },
    uRadius: { value: BED / 100 },
    uHit: { value: new THREE.Vector3() },
    uDeep: { value: 0 },
    uStain: { value: 0 },
    uCrust: { value: new THREE.Vector2() },
  }

  constructor(look: Look) {
    this.wet = look.keep(new THREE.DataTexture(this.pixels, CELLS, CELLS))
    this.wet.magFilter = this.wet.minFilter = THREE.LinearFilter
    this.u.uWet.value = this.wet
    const grounds = look.paint({
      color: '#ffffff',
      sheen: 0.06,
      rough: 0.9,
      patch: {
        key: 'bed',
        uniforms: this.u,
        head: /* glsl */ `
          uniform sampler2D uWet; uniform float uGas; uniform float uNow; uniform float uSpan;
          ${NOISE}
          vec2 foam = vec2(0.0);
          float moist = 0.0;`,
        body: /* glsl */ `
          vec2 here = vOwn.xz / uSpan;
          vec4 wet = texture2D(uWet, here * 0.5 + 0.5);
          float grain = speck(vOwn.xz * 1500.0) * 0.6 + speck(vOwn.xz * 3400.0) * 0.4;
          // The front of the damp is ragged: it runs from crumb to crumb.
          moist = smoothstep(0.32, 0.62, wet.r + (speck(vOwn.xz * 520.0) - 0.5) * 0.35);
          vec3 dry = mix(vec3(0.13, 0.058, 0.026), vec3(0.34, 0.175, 0.085), grain);
          vec3 soaked = mix(vec3(0.018, 0.008, 0.004), vec3(0.075, 0.032, 0.014), grain);
          diffuseColor.rgb = mix(dry, soaked, moist);
          float many = uGas * moist;
          if (many > 0.01) {
            vec2 big = bubbles(vOwn.xz * 125.0, uNow, many * 0.75);
            vec2 small = bubbles(vOwn.xz * 300.0 + 9.0, uNow * 1.6, many * 0.85);
            foam = max(big, small * 0.8);
            vec3 cream = mix(vec3(0.3, 0.13, 0.05), vec3(0.62, 0.36, 0.17), foam.x);
            diffuseColor.rgb = mix(diffuseColor.rgb, cream, min(1.0, foam.x * 1.15));
          }`,
        normal: /* glsl */ `
          {
            float bump = speck(vOwn.xz * 1500.0) * (1.0 - 0.6 * moist) * 0.00045 + foam.x * 0.0011;
            vec3 px = dFdx(-vViewPosition);
            vec3 py = dFdy(-vViewPosition);
            vec3 r1 = cross(py, normal);
            vec3 r2 = cross(normal, px);
            float det = dot(px, r1);
            normal = normalize(abs(det) * normal - sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2) * 1.5);
            roughnessFactor = mix(0.95, 0.42, moist);
            roughnessFactor = mix(roughnessFactor, 0.16, foam.y);
          }`,
      },
    })
    this.bed = new THREE.Mesh(look.keep(disc(RINGS, AROUND)), grounds)

    const water = look.paint({
      color: '#ffffff',
      sheen: 0.06,
      rough: 0.06,
      patch: {
        key: 'water',
        uniforms: this.u,
        head: /* glsl */ `
          uniform sampler2D uWet; uniform float uNow; uniform vec3 uHit; uniform float uDeep; uniform float uRadius;
          ${NOISE}
          float froth = 0.0;`,
        body: /* glsl */ `
          vec2 p = vOwn.xz * uRadius;
          float r = length(vOwn.xz);
          vec2 drift = p * 210.0 + vec2(sin(uNow * 0.5 + p.y * 90.0), cos(uNow * 0.4 + p.x * 80.0)) * 0.5;
          float cells = max(bubbles(drift, uNow * 0.5, 0.75).x, 0.8 * bubbles(p * 470.0 + drift * 0.2, uNow * 0.6, 0.85).x);
          // Blond foam gathers at the paper and where the stream has just been,
          // and a thin veil of it drifts over the rest.
          float ring = smoothstep(0.7, 1.0, r + (speck(p * 240.0 + uNow * 0.1) - 0.5) * 0.22);
          float near = exp(-pow(length(p - uHit.xy) / 0.011, 2.0)) * uHit.z;
          vec2 slow = vec2(uNow * 0.12, -uNow * 0.09);
          float veil = smoothstep(0.3, 1.0, speck(p * 75.0 + slow) * 0.65 + speck(p * 190.0 - slow) * 0.35);
          froth = clamp(ring * 0.9 + near * 0.6 + veil * 0.5, 0.0, 0.95);
          vec3 brew = mix(vec3(0.16, 0.055, 0.014), vec3(0.04, 0.0125, 0.0045), smoothstep(0.0, 0.012, uDeep));
          vec3 blond = mix(vec3(0.24, 0.105, 0.04), vec3(0.62, 0.38, 0.19), 0.25 + 0.75 * cells);
          diffuseColor.rgb = mix(brew, blond, froth);
          froth *= cells;
          float edge = 1.0 - smoothstep(0.94, 1.0, r);
          diffuseColor.a = clamp((1.0 - exp(-uDeep * 260.0)) * mix(0.8, 1.0, edge) * smoothstep(0.0, 0.0015, uDeep), 0.0, 1.0);`,
        normal: /* glsl */ `
          {
            float far = length(p - uHit.xy);
            float wave = sin(far * 1500.0 - uNow * 26.0) * exp(-far * 95.0) * uHit.z * 0.0002
              + (speck(p * 260.0 + uNow * 1.3) + speck(p * 200.0 - uNow)) * 0.00012;
            wave += froth * 0.0006;
            vec3 px = dFdx(-vViewPosition);
            vec3 py = dFdy(-vViewPosition);
            vec3 r1 = cross(py, normal);
            vec3 r2 = cross(normal, px);
            float det = dot(px, r1);
            normal = normalize(abs(det) * normal - sign(det) * (dFdx(wave) * r1 + dFdy(wave) * r2) * 1.5);
            roughnessFactor = mix(0.05, 0.5, froth);
          }`,
      },
    })
    water.transparent = true
    water.depthWrite = false
    this.water = new THREE.Mesh(this.bed.geometry.clone(), water)
    look.keep(this.water.geometry)
    this.water.renderOrder = 3
    this.group.add(this.bed, this.water)
    this.bed.visible = this.water.visible = false
  }

  /** For the paper: how high it is stained, and what the grounds leave on it. */
  get stains() {
    return this.u
  }
  static readonly PAPER = {
    key: 'filter',
    head: /* glsl */ `uniform float uStain; uniform vec2 uCrust; ${NOISE}`,
    body: /* glsl */ `
      float up = vOwn.y;
      vec2 round = vec2(atan(vOwn.x, vOwn.z) * 6.0, up * 130.0);
      float a = atan(vOwn.x, vOwn.z);
      float edge = uStain + 0.0011 * (sin(a * 3.0 + 1.0) + 0.7 * sin(a * 7.0) + 0.5 * sin(a * 13.0 + 2.0) + 0.3 * sin(a * 29.0));
      float stain = step(0.001, uStain) * (1.0 - smoothstep(edge - 0.003, edge + 0.001, up));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.29, 0.14), stain * (0.55 + 0.45 * smoothstep(edge - 0.012, edge, up)));
      // Grounds left behind on the paper as the water sinks.
      float crumbs = speck(vec2(atan(vOwn.x, vOwn.z) * 60.0, up * 2600.0)) * 0.55 + speck(round * 5.0) * 0.45;
      float reach = 1.0 - smoothstep(uCrust.x, max(uCrust.y, uCrust.x + 0.0001), up);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.02, 0.009), step(0.001, reach) * smoothstep(0.003, 0.008, uCrust.y - uCrust.x) * (1.0 - smoothstep(0.4, 0.56, crumbs + (1.0 - reach) * 0.55)) * step(0.001, uCrust.y));
      diffuseColor.rgb *= 0.93 + 0.07 * speck(vec2(round.x * 30.0, up * 3000.0));`,
  }

  update(sim: Sim, filled: number, now: number) {
    const { u } = this
    this.bed.visible = filled > 0
    if (!filled) {
      this.water.visible = false
      u.uStain.value = 0
      u.uCrust.value.set(0, 0)
      return
    }
    const bed = levelOf(sim.bedVolume * filled) / 100
    u.uNow.value = now
    u.uGas.value = sim.gas
    if (sim.revision !== this.revision) {
      this.revision = sim.revision
      for (let i = 0; i < CELLS * CELLS; i++) this.pixels[i * 4] = Math.round(255 * sim.damp[i])
      this.wet.needsUpdate = true
    }
    // The coffee lies a little hollow once water has gone through it.
    const hollow = 0.004 * Math.min(1, sim.coffee / 200)
    const swell = 0.0042 * sim.gas
    const shape = [bed.toFixed(5), sim.revision, hollow.toFixed(4), swell.toFixed(5)].join()
    if (shape !== this.shape) {
      this.shape = shape
      const { position } = this.bed.geometry.attributes
      const lay = (i: number, x: number, z: number, r: number) => {
        const cx = Math.min(CELLS - 1, Math.max(0, Math.floor(((x + 1) / 2) * CELLS)))
        const cz = Math.min(CELLS - 1, Math.max(0, Math.floor(((z + 1) / 2) * CELLS)))
        const y = bed + (r * r - 0.4) * hollow * 2 + swell * (1 - r * r) - (sim.dug[cz * CELLS + cx] / 100) * (1 - r ** 6) + 0.0004 * Math.sin(x * 9 + z * 7)
        const reach = r === 1 ? (y * SLOPE + 0.0003) : Math.min(bed, y) * SLOPE * r
        position.setXYZ(i, r ? (x / r) * reach : 0, y, r ? (z / r) * reach : 0)
      }
      lay(0, 0, 0, 0)
      for (let j = 1; j <= RINGS; j++)
        for (let i = 0; i < AROUND; i++) {
          const a = (i / AROUND) * Math.PI * 2
          const r = j / RINGS
          lay(1 + (j - 1) * AROUND + i, Math.sin(a) * r, Math.cos(a) * r, r)
        }
      position.needsUpdate = true
      this.bed.geometry.computeVertexNormals()
    }
    const level = sim.level / 100
    const deep = sim.deep / 100
    this.water.visible = deep > 0.0004
    this.water.position.y = level
    this.water.scale.set(level * SLOPE + 0.0002, 1, level * SLOPE + 0.0002)
    u.uDeep.value = deep
    u.uRadius.value = level * SLOPE
    u.uHit.value.set(sim.at.x / 100, sim.at.y / 100, Math.min(1, sim.landing / 10))
    const reach = Math.max(level, bed)
    if (sim.water > 0) {
      u.uStain.value = Math.max(u.uStain.value, reach + 0.004)
      u.uCrust.value.set(bed, Math.max(u.uCrust.value.y, reach))
    }
    this.surface = deep > 0.0004 ? level : bed
  }
  /** Height of what the stream falls on. */
  surface = 0
}
