import * as THREE from 'three'

/** Geometry for the coffee things: everything here is turned, bent or folded from a few numbers. */

type Point = [number, number]
const SHARP = Math.cos(THREE.MathUtils.degToRad(38))

/**
 * Turned on a lathe from radius and height pairs, with edges kept where the
 * outline has a corner. `shape` may push a point outwards, for a spout.
 */
export function lathe(
  outline: Point[],
  { n = 40, from = 0, to = Math.PI * 2, shape }: { n?: number; from?: number; to?: number; shape?: (angle: number, y: number) => number } = {}
) {
  const normals = outline.slice(1).map(([r, y], i) => {
    const [r0, y0] = outline[i]
    const length = Math.hypot(r - r0, y - y0) || 1
    return [(y - y0) / length, -(r - r0) / length] as Point
  })
  // Each length of the outline is a row of its own; corners do not share normals.
  const rows: { at: Point; normal: Point }[] = []
  const faces: number[] = []
  normals.forEach((normal, i) => {
    const meet = (other?: Point): Point => {
      if (!other || normal[0] * other[0] + normal[1] * other[1] < SHARP) return normal
      const sum: Point = [normal[0] + other[0], normal[1] + other[1]]
      const length = Math.hypot(...sum)
      return [sum[0] / length, sum[1] / length]
    }
    faces.push(rows.length)
    rows.push({ at: outline[i], normal: meet(normals[i - 1]) }, { at: outline[i + 1], normal: meet(normals[i + 1]) })
  })
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (const row of rows)
    for (let i = 0; i <= n; i++) {
      const angle = from + ((to - from) * i) / n
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
      const r = row.at[0] + (row.at[0] > 0 ? (shape?.(angle, row.at[1]) ?? 0) : 0)
      position.push(r * sin, row.at[1], r * cos)
      normal.push(row.normal[0] * sin, row.normal[1], row.normal[0] * cos)
      uv.push(i / n, row.at[1])
    }
  for (const row of faces)
    for (let i = 0; i < n; i++) {
      const [a, b] = [row * (n + 1) + i, (row + 1) * (n + 1) + i]
      index.push(a, a + 1, b, b, a + 1, b + 1)
    }
  const geometry = made(position, normal, uv, index)
  if (shape) geometry.computeVertexNormals()
  return geometry
}

function made(position: number[], normal: number[], uv: number[], index: number[]) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

/** A pipe along points, its width given at each of them. */
export function pipe(points: [number, number, number][], widths: number[], { n = 28, round = 12, flat = 1 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal')
  const frames = curve.computeFrenetFrames(n, false)
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const at = new THREE.Vector3()
  const out = new THREE.Vector3()
  const push = (t: number, i: number, width: number, end = 0) => {
    curve.getPointAt(t, at)
    for (let k = 0; k <= round; k++) {
      const a = (k / round) * Math.PI * 2
      out.copy(frames.normals[i]).multiplyScalar(Math.cos(a) * flat).addScaledVector(frames.binormals[i], Math.sin(a))
      position.push(at.x + out.x * width, at.y + out.y * width, at.z + out.z * width)
      if (end) out.copy(frames.tangents[i]).multiplyScalar(end)
      else out.normalize()
      normal.push(out.x, out.y, out.z)
      uv.push(k / round, t)
    }
  }
  const width = (t: number) => {
    const s = t * (widths.length - 1)
    const i = Math.min(widths.length - 2, Math.floor(s))
    return widths[i] + (widths[i + 1] - widths[i]) * (s - i)
  }
  push(0, 0, 0, -1)
  push(0, 0, width(0), -1)
  for (let i = 0; i <= n; i++) push(i / n, i, width(i / n))
  push(1, n, width(1), 1)
  push(1, n, 0, 1)
  for (let i = 0; i < n + 4; i++)
    for (let k = 0; k < round; k++) {
      const [a, b] = [i * (round + 1) + k, (i + 1) * (round + 1) + k]
      index.push(a, a + 1, b, b, a + 1, b + 1)
    }
  return made(position, normal, uv, index)
}

/** A flat slab with rounded corners and edges, standing on the ground. */
export function slab(width: number, height: number, depth: number, round: number, edge = 0.002) {
  const [w, d, r] = [width / 2 - edge, depth / 2 - edge, Math.max(0.0005, round - edge)]
  const shape = new THREE.Shape()
  shape.moveTo(-w + r, -d)
  shape.lineTo(w - r, -d).absarc(w - r, -d + r, r, -Math.PI / 2, 0, false)
  shape.lineTo(w, d - r).absarc(w - r, d - r, r, 0, Math.PI / 2, false)
  shape.lineTo(-w + r, d).absarc(-w + r, d - r, r, Math.PI / 2, Math.PI, false)
  shape.lineTo(-w, -d + r).absarc(-w + r, -d + r, r, Math.PI, Math.PI * 1.5, false)
  return new THREE.ExtrudeGeometry(shape, {
    depth: height - edge * 2,
    bevelEnabled: true,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments: 3,
    curveSegments: 6,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, edge, 0)
}

/** A paper pouch: a rounded box that narrows to a flat seam, open at the top. */
export function pouch(width: number, height: number, depth: number) {
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 40, 14, true)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const v = position.getY(i) + 0.5
    const a = Math.atan2(position.getX(i), position.getZ(i))
    const [c, s] = [Math.cos(a), Math.sin(a)]
    // A rounded square at the foot, closing to an almond at the mouth.
    const square = (q: number) => Math.sign(q) * Math.abs(q) ** 0.45
    const close = THREE.MathUtils.smoothstep(v, 0.35, 1)
    const crease = 0.0025 * Math.sin(v * 21 + c * 3) * Math.sin(a * 3 + v * 5)
    position.setXYZ(
      i,
      square(s) * (width / 2) * (1 - 0.04 * Math.sin(v * 3)) + crease,
      v * height + 0.004 * close * Math.cos(a * 2),
      (square(c) * (1 - close) + c * close) * (depth / 2) * (1 - 0.42 * close) + crease
    )
  }
  geometry.computeVertexNormals()
  return geometry
}

/** A disc of rings, of radius 1, whose points can be moved up and down. */
export function disc(rings: number, n: number) {
  const position: number[] = [0, 0, 0]
  const index: number[] = []
  for (let j = 1; j <= rings; j++)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      position.push((Math.sin(a) * j) / rings, 0, (Math.cos(a) * j) / rings)
    }
  for (let i = 0; i < n; i++) index.push(0, 1 + i, 1 + ((i + 1) % n))
  for (let j = 1; j < rings; j++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [1 + (j - 1) * n + i, 1 + (j - 1) * n + ((i + 1) % n)]
      index.push(a, a + n, b, b, a + n, b + n)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Where things come to rest when they are dropped into a round vessel one after
 * another: each takes the lowest of a few places, so the heap stays level.
 */
export function heap(count: number, radius: number, size: number, volume: number, random: () => number) {
  const n = 9
  const cell = (radius * 2) / n
  const height = new Float32Array(n * n)
  const spots: { x: number; y: number; z: number; turn: THREE.Euler }[] = []
  const inside = radius - size * 0.45
  for (let i = 0; i < count; i++) {
    let best = { x: 0, z: 0, y: Infinity }
    for (let k = 0; k < 5; k++) {
      const r = inside * Math.sqrt(random())
      const a = random() * Math.PI * 2
      const [x, z] = [r * Math.cos(a), r * Math.sin(a)]
      const y = height[Math.floor((z + radius) / cell) * n + Math.floor((x + radius) / cell)] + 0.12 * r
      if (y < best.y) best = { x, z, y }
    }
    let sum = 0
    const near: [number, number][] = []
    for (let k = 0; k < n * n; k++) {
      const dx = ((k % n) + 0.5) * cell - radius - best.x
      const dz = (Math.floor(k / n) + 0.5) * cell - radius - best.z
      const w = Math.exp(-(dx * dx + dz * dz) / (size * size * 0.8))
      if (w < 0.02) continue
      near.push([k, w])
      sum += w
    }
    spots.push({
      x: best.x,
      y: best.y - 0.12 * Math.hypot(best.x, best.z) + size * 0.32,
      z: best.z,
      turn: new THREE.Euler((random() - 0.5) * 1.1, random() * 6.3, (random() - 0.5) * 1.1),
    })
    for (const [k, w] of near) height[k] += (volume * w) / sum / (cell * cell)
  }
  return spots
}

export function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
