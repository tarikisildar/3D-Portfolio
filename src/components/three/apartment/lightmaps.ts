import * as THREE from 'three'
import { lightFile, roomFile, type RoomFile } from '@/data/chapters/files'
import { readsAvif } from '../arrival/avif'
import { downloads } from '../arrival/downloads'

/**
 * The baked light, one image per light source, and the pass that adds them up.
 *
 * Every source in the flat was path traced on its own. Light is additive, so
 * the room under any mix of them is the weighted sum of those images, with
 * shadows and bounce light already right. The sum goes into one texture that
 * all the materials read, and it is only redone when a weight changes: an idle
 * room costs exactly as much as an unlit one.
 */

type GroupMeta = {
  range: number
  kind: 'lamp' | 'natural'
  color: [number, number, number]
  /** Where the lamp is, in the room's own coordinates. */
  at?: [number, number, number]
}
type LightFile = {
  size: number
  half: number
  /** The images hold (light / range) to the power of 1 / curve. */
  curve?: 2 | 3
  groups: Record<string, GroupMeta>
}

export type LightGroup = GroupMeta & {
  id: string
  /** How bright the room is under this group alone; see measure(). */
  mean: number
  /** The same for each room of the plan. */
  rooms: number[]
  /** What the compositor should add, per channel. Set every frame it changes. */
  weight: THREE.Color
  /** 0 until the image is on the GPU, then eased to 1 so late arrivals fade in. */
  ready: number
}

type Source = {
  file: RoomFile
  /** Kept compressed, so an image can leave the GPU and return without a download. */
  blob: Promise<Blob> | null
  texture: THREE.Texture | null
  uploading: Promise<void> | null
  lastUsed: number
}

/** Brightness of an ordinary room; see MEAN_REFERENCE in lightRig.ts. */
const MAKESHIFT = 0.05
/** Images per pass. WebGL2 guarantees 16 units; 8 keeps weak drivers happy. */
const BATCH = 8
/** Brightest light the 8-bit fallback can hold. */
export const PACKED_RANGE = 4

/** Phones get a quarter of the pixels; their screens could not show the rest. */
export function prefersSmallMaps() {
  if (!window.matchMedia('(pointer: coarse)').matches) return false
  // Safari does not say how much there is, and an iPad is the one to run out
  // first, so not knowing counts as little.
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 0
  return Math.min(window.screen.width, window.screen.height) < 600 || memory <= 4
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`
// The images hold a square or cube root of light / range, which spends their 256
// steps the way the eye does. The range is folded into the weight on the CPU.
const fragmentShader = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D maps[${BATCH}];
  uniform vec3 weights[${BATCH}];
  uniform float cubed;
  uniform float packed;
  void main() {
    vec3 sum = vec3(0.0);
    vec3 texel;
    ${Array.from(
      { length: BATCH },
      (_, i) => `texel = texture2D(maps[${i}], vUv).rgb; sum += texel * texel * mix(vec3(1.0), texel, cubed) * weights[${i}];`
    ).join('\n    ')}
    gl_FragColor = vec4(packed > 0.0 ? pow(sum / packed, vec3(1.0 / 3.0)) : sum, 1.0);
  }
`

export class Lightmaps {
  readonly groups = new Map<string, LightGroup>()
  private rt: THREE.WebGLRenderTarget | null = null
  /** True where half-float targets do not exist; see attach(). */
  packed = false
  private sources = new Map<string, Source>()
  private disposed = false
  /**
   * Per room, places in the atlas that are walls and floors of that room, as
   * u, v, area. Set before the first load(); measure() reads them.
   */
  probes: Float32Array[] = []
  private size: number
  private readonly whole: number
  private readonly curve: 2 | 3
  /** Whether there are whole images this browser can read. */
  private readonly sharper: boolean
  private readonly black: THREE.DataTexture
  private readonly pass: THREE.ShaderMaterial
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.Camera()
  private renderer: THREE.WebGLRenderer | null = null

  private constructor(
    file: LightFile,
    private readonly base: string,
    /** For a phone: fewer pixels, and less kept at hand. */
    readonly small: boolean,
    /** Half-size images for now, because the connection is slow. */
    private half: boolean,
    private readonly avif: boolean
  ) {
    this.curve = file.curve ?? 2
    const [group] = Object.keys(file.groups)
    this.sharper = lightFile(base, group, false, avif).url !== lightFile(base, group, true, avif).url
    this.half ||= !this.sharper
    for (const [id, meta] of Object.entries(file.groups)) {
      this.groups.set(id, { ...meta, id, mean: 0, rooms: [], weight: new THREE.Color(0, 0, 0), ready: 0 })
      this.sources.set(id, {
        file: this.fileOf(id),
        blob: null,
        texture: null,
        uploading: null,
        lastUsed: 0,
      })
    }

    this.whole = file.size
    this.size = this.half ? file.half : file.size
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
    this.black.needsUpdate = true
    this.pass = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        maps: { value: Array.from({ length: BATCH }, () => this.black) },
        weights: { value: Array.from({ length: BATCH }, () => new THREE.Color(0, 0, 0)) },
        cubed: { value: this.curve === 3 ? 1 : 0 },
        packed: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    })
    // One triangle that covers the target: no seam down the diagonal.
    const triangle = new THREE.BufferGeometry()
    triangle.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
    )
    const mesh = new THREE.Mesh(triangle, this.pass)
    mesh.frustumCulled = false
    this.scene.add(mesh)
  }

  static async open(base: string) {
    const { url, size } = roomFile(`${base}light.json`)
    const file = JSON.parse(await (await downloads().get(url, size, true)).text()) as LightFile
    const small = prefersSmallMaps()
    const avif = await (window.__early?.avif ?? readsAvif())
    return new Lightmaps(file, base, small, small || (window.__early?.half ?? false), avif)
  }

  private fileOf(id: string) {
    return lightFile(this.base, id, this.half, this.avif)
  }

  /**
   * Download without decoding. `first` for what a room needs before it can be
   * shown; it counts towards the progress the page reports.
   */
  async fetch(ids: Iterable<string>, first = false) {
    await Promise.all([...ids].map((id) => this.blobOf(id, first)))
  }

  private blobOf(id: string, first = false): Promise<Blob> {
    const source = this.sources.get(id)
    if (!source) return Promise.reject(new Error(`No light group "${id}"`))
    source.blob ??= downloads().get(source.file.url, source.file.size, first)
    // A failed download must not be remembered, or the lamp stays dead.
    source.blob.catch(() => {
      source.blob = null
    })
    return source.blob
  }

  isLoaded(id: string) {
    return Boolean(this.sources.get(id)?.texture)
  }

  /** Put a group's image on the GPU. Resolves at once if it is already there. */
  load(id: string): Promise<void> {
    const source = this.sources.get(id)
    if (!source || source.texture) return Promise.resolve()
    source.uploading ??= this.upload(id, source).finally(() => {
      source.uploading = null
    })
    return source.uploading
  }

  private async upload(id: string, source: Source) {
    const bitmap = await decode(await this.blobOf(id))
    const group = this.groups.get(id)
    if (this.disposed || !this.renderer || !group) {
      bitmap.close()
      return
    }
    if (!group.mean) Object.assign(group, measure(bitmap, group.range, this.curve, this.probes))

    source.texture = this.toTexture(bitmap)
    source.lastUsed = performance.now()
  }

  private toTexture(bitmap: ImageBitmap) {
    if (this.disposed || !this.renderer) {
      bitmap.close()
      return null
    }
    const texture = new THREE.Texture(bitmap as unknown as HTMLImageElement)
    // Raw data, first row at v = 0 (the glTF convention), one texel per texel.
    texture.colorSpace = THREE.NoColorSpace
    texture.flipY = false
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.needsUpdate = true
    // Upload now rather than in the middle of the first frame that reads it.
    this.renderer.initTexture(texture)
    // The blob can make another; holding the pixels as well would double it.
    bitmap.close()
    return texture
  }

  /**
   * Level of the even light that stands in while none of the images could be
   * had yet. Gone as soon as the first one is.
   */
  get makeshift() {
    let ready = 0
    for (const group of this.groups.values()) ready = Math.max(ready, group.ready)
    return MAKESHIFT * (1 - ready)
  }

  /** Whether sharper images are worth fetching now that the room is up. */
  get coarse() {
    return this.half && this.sharper && !this.small
  }

  /**
   * Swap the half-size images for whole ones, all at once and with nothing to
   * see but finer shadows: everything in use is on the GPU before the change.
   */
  async sharpen() {
    if (!this.coarse) return
    this.half = false
    const used = [...this.sources].filter(([, source]) => source.texture)
    const files = used.map(([id]) => this.fileOf(id))
    const images = await Promise.all(
      files.map(async ({ url, size }) => decode(await downloads().get(url, size)))
    ).catch(() => null)
    if (this.disposed || !images) {
      images?.forEach((image) => image.close())
      this.half = true
      return
    }
    const sharp = images.map((image) => this.toTexture(image))
    for (const [id, source] of this.sources) {
      source.file = this.fileOf(id)
      source.blob = null
    }
    used.forEach(([, source], i) => {
      source.texture?.dispose()
      source.texture = sharp[i]
    })
    this.size = this.whole
    this.rt?.setSize(this.size, this.size)
    this.compose()
  }

  /**
   * Bind to a renderer. Until this is called nothing can be uploaded.
   *
   * The sum is stored in half floats: light has no upper limit, and 8 linear
   * bits would band badly in a dark room. The few GPUs that cannot draw to
   * half floats get cube roots in 8 bits, much like the files, in one pass,
   * since packed values cannot be added by blending.
   */
  attach(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer
    if (this.rt) return
    this.packed = !(
      renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float')
    )
    this.pass.uniforms.packed.value = this.packed ? PACKED_RANGE : 0
    this.rt = new THREE.WebGLRenderTarget(this.size, this.size, {
      type: this.packed ? THREE.UnsignedByteType : THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      colorSpace: THREE.NoColorSpace,
      depthBuffer: false,
      // No mipmaps: the atlas packs its islands a few texels apart, and even
      // the first level would mix in light from across the room. Light is
      // smooth enough not to need them.
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    })
    // TEXCOORD_1 in the model.
    this.rt.texture.channel = 1
  }

  /** The room's light, for every material to read. Only valid once attached. */
  get target(): THREE.WebGLRenderTarget {
    if (!this.rt) throw new Error('Lightmaps: attach() first')
    return this.rt
  }

  /** Add up every group with a weight. */
  compose() {
    const renderer = this.renderer
    if (!renderer) return
    let active = [...this.groups.values()].filter(
      (g) => this.isLoaded(g.id) && g.ready > 0 && peak(g.weight) > 1e-5
    )
    if (this.packed && active.length > BATCH) {
      active = active
        .sort((a, b) => peak(b.weight) * b.mean - peak(a.weight) * a.mean)
        .slice(0, BATCH)
    }

    const previous = renderer.getRenderTarget()
    const autoClear = renderer.autoClear
    const clearColor = renderer.getClearColor(new THREE.Color())
    const clearAlpha = renderer.getClearAlpha()
    const now = performance.now()

    renderer.autoClear = false
    renderer.setRenderTarget(this.target)
    // Evenly lit is better than black while there is nothing else.
    renderer.setClearColor(new THREE.Color().setScalar(this.makeshift), 1)
    renderer.clear(true, false, false)

    const { maps, weights } = this.pass.uniforms
    for (let start = 0; start < active.length; start += BATCH) {
      for (let i = 0; i < BATCH; i++) {
        const group = active[start + i]
        const source = group && this.sources.get(group.id)
        maps.value[i] = source?.texture ?? this.black
        const weight = weights.value[i] as THREE.Color
        if (group && source) {
          weight.copy(group.weight).multiplyScalar(group.range * group.ready)
          source.lastUsed = now
        } else {
          weight.setRGB(0, 0, 0)
        }
      }
      renderer.render(this.scene, this.camera)
    }

    renderer.setClearColor(clearColor, clearAlpha)
    renderer.autoClear = autoClear
    renderer.setRenderTarget(previous)
  }

  /**
   * Let go of images nothing is using. The compressed copies stay, so a lamp
   * switched back on costs one decode and no download.
   */
  trim(keep: number) {
    const idle = [...this.sources.entries()]
      .filter(([, s]) => s.texture)
      .sort(([, a], [, b]) => b.lastUsed - a.lastUsed)
    for (const [id, source] of idle.slice(keep)) {
      const group = this.groups.get(id)
      if (!group || peak(group.weight) > 1e-5) continue
      source.texture?.dispose()
      source.texture = null
      group.ready = 0
    }
  }

  /** The GL context was lost and is back: every texture has to be made again. */
  forgetTextures() {
    for (const [id, source] of this.sources) {
      source.texture?.dispose()
      source.texture = null
      const group = this.groups.get(id)
      if (group) group.ready = 0
    }
    this.rt?.dispose()
    this.black.needsUpdate = true
  }

  dispose() {
    this.disposed = true
    this.renderer = null
    this.forgetTextures()
    this.black.dispose()
    this.pass.dispose()
    ;(this.scene.children[0] as THREE.Mesh).geometry.dispose()
  }
}

const peak = (c: THREE.Color) => Math.max(c.r, c.g, c.b)

async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  } catch {
    // Older browsers reject the options; without a colour profile in the file
    // the plain call gives the same pixels.
    return createImageBitmap(blob)
  }
}

/**
 * Rough brightness of a map, for the whole flat and for each room. Averages
 * the square roots and squares the result, which stops a few blown-out texels
 * beside a bulb from speaking for the room, much as the eye does.
 */
function measure(bitmap: ImageBitmap, range: number, curve: number, probes: Float32Array[]) {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { mean: 0.02, rooms: probes.map(() => 0.02) }
  ctx.imageSmoothingQuality = 'medium'
  ctx.drawImage(bitmap, 0, 0, size, size)
  const { data } = ctx.getImageData(0, 0, size, size)
  const roots = Float32Array.from({ length: 256 }, (_, value) => (value / 255) ** (curve / 2))
  const root = (i: number) => roots[data[i]] * 0.2126 + roots[data[i + 1]] * 0.7152 + roots[data[i + 2]] * 0.0722
  const light = (average: number) => Math.max(average * average * range, 1e-6)

  let sum = 0
  for (let i = 0; i < data.length; i += 4) sum += root(i)
  const mean = light(sum / (size * size))
  return {
    mean,
    rooms: probes.map((probe) => {
      let total = 0
      let area = 0
      for (let i = 0; i < probe.length; i += 3) {
        const x = Math.min(size - 1, Math.floor(probe[i] * size))
        const y = Math.min(size - 1, Math.floor(probe[i + 1] * size))
        total += root((y * size + x) * 4) * probe[i + 2]
        area += probe[i + 2]
      }
      return area ? light(total / area) : mean
    }),
  }
}
