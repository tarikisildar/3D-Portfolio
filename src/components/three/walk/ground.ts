/**
 * Where a person fits in a room: a fine grid over the floor that knows how far
 * it is from every point to the nearest thing one would bump into.
 *
 * Plain arithmetic in metres of the room, x to the right and z towards you, so
 * it can be tested without a browser. survey.ts fills it from the model.
 */

type Rect = [x0: number, z0: number, x1: number, z1: number]
export type Spot = { x: number; z: number }

/** Edge of a grid cell. The way past the open kitchen door is half a metre. */
const CELL = 0.025
/** Half the width of whoever walks here. */
export const BODY = 0.18
/** What is lower is stepped over, what is higher is walked under. */
const STEP = 0.1
const HEAD = 1.75
/** How far from things one comes to a stop, where there is room for it. */
const STANDING = 0.5
/** How far on somebody who is caught on something meant to go. */
const AHEAD = 0.8
/** A path keeps this much clear of things where there is room for it. */
const COMFORT = 0.34
/** Things below this can be clicked to walk up to; higher is a picture on a wall. */
const REACH = 1.3

export class Ground {
  private readonly nx: number
  private readonly nz: number
  /** How high whatever stands on a cell is; 0 is floor, Infinity a wall. */
  private readonly tall: Float32Array
  /** Metres to the nearest obstacle. */
  private readonly clear: Float32Array
  /** Cells one can stand on and get to. */
  private readonly open: Uint8Array

  constructor(private readonly extent: Rect) {
    this.nx = Math.ceil((extent[2] - extent[0]) / CELL)
    this.nz = Math.ceil((extent[3] - extent[1]) / CELL)
    const cells = this.nx * this.nz
    this.tall = new Float32Array(cells)
    this.clear = new Float32Array(cells)
    this.open = new Uint8Array(cells)
  }

  private column = (x: number) => Math.floor((x - this.extent[0]) / CELL)
  private row = (z: number) => Math.floor((z - this.extent[1]) / CELL)
  private cellAt(x: number, z: number) {
    const i = this.column(x)
    const j = this.row(z)
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i
  }
  private centre = (cell: number): Spot => ({
    x: this.extent[0] + ((cell % this.nx) + 0.5) * CELL,
    z: this.extent[1] + (Math.floor(cell / this.nx) + 0.5) * CELL,
  })

  // ------------------------------------------------------------- surveying

  /** Close an area altogether: a wall, or a room that is not shown. */
  wall([x0, z0, x1, z1]: Rect) {
    const i1 = Math.min(this.nx - 1, this.column(x1))
    const j1 = Math.min(this.nz - 1, this.row(z1))
    for (let j = Math.max(0, this.row(z0)); j <= j1; j++) {
      for (let i = Math.max(0, this.column(x0)); i <= i1; i++) this.tall[j * this.nx + i] = Infinity
    }
  }

  /** Mark every cell that a triangle, given as nine numbers, touches between step and head. */
  triangle(p: ArrayLike<number>) {
    const top = Math.max(p[1], p[4], p[7])
    if (top < STEP || Math.min(p[1], p[4], p[7]) > HEAD) return
    let shape: number[][] = [[p[0], p[2], p[1]], [p[3], p[5], p[4]], [p[6], p[8], p[7]]]
    shape = cut(cut(shape, 2, STEP, 1), 2, HEAD, -1)
    if (!shape.length) return
    const height = top > HEAD ? Infinity : top
    const zs = shape.map((v) => v[1])
    const last = Math.min(this.nz - 1, this.row(Math.max(...zs)))
    for (let j = Math.max(0, this.row(Math.min(...zs))); j <= last; j++) {
      // The part of it in this row of cells, which can be a mere line.
      const z = this.extent[1] + j * CELL
      const strip = cut(cut(shape, 1, z, 1), 1, z + CELL, -1)
      if (!strip.length) continue
      let from = Infinity
      let to = -Infinity
      for (const [x] of strip) {
        from = Math.min(from, x)
        to = Math.max(to, x)
      }
      const end = Math.min(this.nx - 1, this.column(to))
      for (let i = Math.max(0, this.column(from)); i <= end; i++) {
        const cell = j * this.nx + i
        if (this.tall[cell] < height) this.tall[cell] = height
      }
    }
  }

  /** Work out the clearances, and what can be reached from where one may start. */
  finish(starts: Spot[]) {
    this.measure()
    const queue: number[] = []
    for (const start of starts) {
      const cell = this.search(start, 1, (c) => this.clear[c] >= BODY)
      if (cell >= 0 && !this.open[cell]) {
        this.open[cell] = 1
        queue.push(cell)
      }
    }
    while (queue.length) {
      const cell = queue.pop()!
      for (const next of this.around(cell)) {
        if (this.open[next] || this.clear[next] < BODY) continue
        this.open[next] = 1
        queue.push(next)
      }
    }
    return this
  }

  /** Exact distance to the nearest obstacle, by the lower envelope of parabolas. */
  private measure() {
    const { nx, nz, tall, clear } = this
    const FAR = 1e9
    for (let c = 0; c < tall.length; c++) clear[c] = tall[c] ? 0 : FAR
    const n = Math.max(nx, nz)
    const line = new Float64Array(n)
    const v = new Int32Array(n)
    const edge = new Float64Array(n + 1)
    const pass = (length: number, start: number, step: number) => {
      for (let q = 0; q < length; q++) line[q] = clear[start + q * step]
      let k = 0
      v[0] = 0
      edge[0] = -Infinity
      edge[1] = Infinity
      for (let q = 1; q < length; q++) {
        let s: number
        do {
          const r = v[k]
          s = (line[q] + q * q - line[r] - r * r) / (2 * q - 2 * r)
        } while (s <= edge[k] && --k >= 0)
        k++
        v[k] = q
        edge[k] = s
        edge[k + 1] = Infinity
      }
      k = 0
      for (let q = 0; q < length; q++) {
        while (edge[k + 1] < q) k++
        clear[start + q * step] = (q - v[k]) ** 2 + line[v[k]]
      }
    }
    for (let i = 0; i < nx; i++) pass(nz, i, nx)
    for (let j = 0; j < nz; j++) pass(nx, j * nx, 1)
    // From the middle of one cell to the near side of the other.
    for (let c = 0; c < clear.length; c++) clear[c] = Math.max(0, Math.sqrt(clear[c]) - 0.5) * CELL
    // Beyond the edge of the grid there is nothing to stand on either.
    for (let c = 0; c < clear.length; c++) {
      const i = c % nx
      const j = Math.floor(c / nx)
      clear[c] = Math.min(clear[c], Math.min(i, j, nx - 1 - i, nz - 1 - j) * CELL)
    }
  }

  private *around(cell: number) {
    const i = cell % this.nx
    if (i > 0) yield cell - 1
    if (i < this.nx - 1) yield cell + 1
    if (cell >= this.nx) yield cell - this.nx
    if (cell < this.nx * (this.nz - 1)) yield cell + this.nx
  }

  private search({ x, z }: Spot, within: number, fits: (cell: number) => boolean) {
    const reach = Math.ceil(within / CELL)
    const ci = this.column(x)
    const cj = this.row(z)
    let best = -1
    let nearest = within * within
    for (let j = Math.max(0, cj - reach); j <= Math.min(this.nz - 1, cj + reach); j++) {
      for (let i = Math.max(0, ci - reach); i <= Math.min(this.nx - 1, ci + reach); i++) {
        const cell = j * this.nx + i
        const at = this.centre(cell)
        const d = (at.x - x) ** 2 + (at.z - z) ** 2
        if (d >= nearest || !fits(cell)) continue
        nearest = d
        best = cell
      }
    }
    return best
  }

  // --------------------------------------------------------------- walking

  /** Metres to the nearest obstacle, without steps between cells. */
  clearance(x: number, z: number) {
    const u = (x - this.extent[0]) / CELL - 0.5
    const w = (z - this.extent[1]) / CELL - 0.5
    const i = Math.floor(u)
    const j = Math.floor(w)
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.nz - 1) return 0
    const c = j * this.nx + i
    const { clear, nx } = this
    const s = u - i
    const t = w - j
    return (clear[c] * (1 - s) + clear[c + 1] * s) * (1 - t) + (clear[c + nx] * (1 - s) + clear[c + nx + 1] * s) * t
  }

  /** Whether one can stand there. */
  fits(x: number, z: number) {
    const cell = this.cellAt(x, z)
    return cell >= 0 && this.open[cell] === 1
  }

  /** The closest place to stand, if there is one near enough. */
  nearest(spot: Spot, within = 1): Spot | null {
    if (this.fits(spot.x, spot.z)) return spot
    const cell = this.search(spot, within, (c) => this.open[c] === 1)
    return cell < 0 ? null : this.centre(cell)
  }

  /** Take a step, sliding along whatever is in the way. */
  step(from: Spot, dx: number, dz: number): Spot {
    let { x, z } = from
    const parts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (CELL * 0.8)))
    const px = dx / parts
    const pz = dz / parts
    for (let n = 0; n < parts; n++) {
      if (this.fits(x + px, z + pz)) {
        x += px
        z += pz
        continue
      }
      // Which way is away from it?
      const gx = this.clearance(x + CELL, z) - this.clearance(x - CELL, z)
      const gz = this.clearance(x, z + CELL) - this.clearance(x, z - CELL)
      const size = Math.hypot(gx, gz)
      const into = size > 1e-6 ? (px * gx + pz * gz) / (size * size) : 0
      // Along it, a hair outwards so as not to scrape over every cell.
      const away = size > 1e-6 && into < 0 ? (CELL * 0.12) / size : 0
      const tries = [
        [px - into * gx + away * gx, pz - into * gz + away * gz],
        [px, 0],
        [0, pz],
      ]
      const way = tries.find(([a, b]) => Math.abs(a) + Math.abs(b) > 1e-6 && this.fits(x + a, z + b))
      if (!way) break
      x += way[0]
      z += way[1]
    }
    return { x, z }
  }

  /**
   * A step by somebody who only knows the direction. Doorways leave a hand's
   * width to either side, too little to aim for with keys: so whoever is caught
   * on a door frame or a chair is led round it, if it is a short way round.
   */
  stride(from: Spot, dx: number, dz: number): Spot {
    const to = this.step(from, dx, dz)
    const size = Math.hypot(dx, dz)
    if (size < 1e-6 || (to.x - from.x) * dx + (to.z - from.z) * dz > 0.5 * size * size) return to
    const meant = this.nearest({ x: from.x + (dx / size) * AHEAD, z: from.z + (dz / size) * AHEAD }, 0.3)
    const way = meant && this.path(from, meant, AHEAD * 1.5)
    if (!way) return to
    const near = way.find(({ x, z }) => Math.hypot(x - from.x, z - from.z) > CELL) ?? way[way.length - 1]
    const far = Math.hypot(near.x - from.x, near.z - from.z)
    if (far < 1e-6) return to
    const part = Math.min(1, (size * 0.8) / far)
    return this.step(from, (near.x - from.x) * part, (near.z - from.z) * part)
  }

  /** Whether the straight way between two points keeps its distance throughout. */
  private straight(a: Spot, b: Spot, distance: number) {
    const parts = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL * 0.8))
    for (let n = 0; n <= parts; n++) {
      const x = a.x + ((b.x - a.x) * n) / parts
      const z = a.z + ((b.z - a.z) * n) / parts
      if (!this.fits(x, z) || this.clearance(x, z) < distance) return false
    }
    return true
  }

  /**
   * The way from one place to another as corner points, without the start, or
   * null if there is none, or none of at most so many metres. Both ends are moved
   * to where one can stand.
   */
  path(from: Spot, to: Spot, most = Infinity): Spot[] | null {
    const a = this.nearest(from)
    const b = this.nearest(to)
    if (!a || !b) return null
    const start = this.cellAt(a.x, a.z)
    const goal = this.cellAt(b.x, b.z)
    if (start === goal) return [b]

    // A*, with a toll on squeezing past things.
    const { nx } = this
    const gi = goal % nx
    const gj = Math.floor(goal / nx)
    const ahead = (cell: number) => {
      const di = Math.abs((cell % nx) - gi)
      const dj = Math.abs(Math.floor(cell / nx) - gj)
      return Math.max(di, dj) + 0.4142 * Math.min(di, dj)
    }
    const cost = new Float32Array(this.open.length).fill(Infinity)
    const before = new Int32Array(this.open.length).fill(-1)
    const done = new Uint8Array(this.open.length)
    const queue = new Heap()
    cost[start] = 0
    queue.push(start, ahead(start))
    const ways = [-1, 1, -nx, nx, -nx - 1, -nx + 1, nx - 1, nx + 1]
    while (queue.size) {
      const cell = queue.pop()
      if (cell === goal) break
      // Queued again each time a cheaper way to it was found; the first one out is the best.
      if (done[cell]) continue
      done[cell] = 1
      const here = cost[cell]
      for (let w = 0; w < 8; w++) {
        // The grid's rim is never open, so no neighbour is ever off it.
        const next = cell + ways[w]
        if (!this.open[next] || done[next]) continue
        const tight = Math.max(0, COMFORT - this.clear[next]) / COMFORT
        // Rounded as it will be stored, or it could look cheaper than itself.
        const total = Math.fround(here + (w < 4 ? 1 : 1.4142) * (1 + 3 * tight))
        if (total >= cost[next] || (total + ahead(next)) * CELL > most * 4) continue
        cost[next] = total
        before[next] = cell
        queue.push(next, total + ahead(next))
      }
    }
    if (before[goal] < 0) return null

    const cells: number[] = []
    for (let cell = goal; cell >= 0; cell = before[cell]) cells.push(cell)
    if (cells.length * CELL > most) return null
    cells.reverse()

    // Cut out every detour the grid made, but none that kept us off a corner.
    const spots = [a, ...cells.slice(1, -1).map(this.centre), b]
    const way: Spot[] = []
    let at = 0
    while (at < spots.length - 1) {
      let room = COMFORT
      let best = at + 1
      for (let i = at + 1; i < spots.length; i++) {
        room = Math.min(room, this.clearance(spots[i].x, spots[i].z) - 0.01)
        if ((i - at) % 6 && i < spots.length - 1) continue
        if (this.straight(spots[at], spots[i], room)) best = i
      }
      way.push(spots[best])
      at = best
    }
    return way
  }

  /**
   * Where a look from `eye` along `ahead` ends up on the floor, or in front of
   * the piece of furniture it meets. Null for walls, windows and the ceiling.
   */
  pick(eye: { x: number; y: number; z: number }, ahead: { x: number; y: number; z: number }): Spot | null {
    if (ahead.y > -0.01) return null
    const flat = Math.hypot(ahead.x, ahead.z)
    const reach = eye.y / -ahead.y
    const parts = Math.max(1, Math.ceil((reach * flat) / CELL))
    let x = eye.x
    let z = eye.z
    let inOpen = false
    for (let n = 1; n <= parts; n++) {
      const t = (reach * n) / parts
      x = eye.x + ahead.x * t
      z = eye.z + ahead.z * t
      const y = eye.y + ahead.y * t
      const cell = this.cellAt(x, z)
      const height = cell < 0 ? Infinity : this.tall[cell]
      // One may be leaning over a worktop to begin with.
      if (height <= y) inOpen = true
      else if (inOpen) {
        if (y > REACH) return null
        break
      }
    }
    const spot = this.nearest({ x, z }, 0.9)
    return spot && this.backOff(spot)
  }

  /** Nobody stops with their nose to the wall: a little away from it, if there is room. */
  private backOff(spot: Spot): Spot {
    let { x, z } = spot
    for (let n = 0; n < 24; n++) {
      const here = this.clearance(x, z)
      if (here >= STANDING) break
      const gx = this.clearance(x + CELL, z) - this.clearance(x - CELL, z)
      const gz = this.clearance(x, z + CELL) - this.clearance(x, z - CELL)
      const size = Math.hypot(gx, gz)
      if (size < 1e-6) break
      const [nx, nz] = [x + (gx / size) * 0.02, z + (gz / size) * 0.02]
      // In a narrow place the middle is as far as one gets.
      if (!this.fits(nx, nz) || this.clearance(nx, nz) <= here) break
      x = nx
      z = nz
    }
    return { x, z }
  }
}

/** The part of a flat shape where one coordinate is at least, or at most, `limit`. */
function cut(shape: number[][], axis: number, limit: number, side: 1 | -1) {
  const out: number[][] = []
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i]
    const b = shape[(i + 1) % shape.length]
    const da = (a[axis] - limit) * side
    const db = (b[axis] - limit) * side
    if (da >= 0) out.push(a)
    if (da > 0 !== db > 0 && da !== db) {
      const t = da / (da - db)
      if (t > 0 && t < 1) out.push(a.map((v, k) => v + (b[k] - v) * t))
    }
  }
  return out
}

/** A binary heap of cells, cheapest first. */
class Heap {
  private readonly cells: number[] = []
  private readonly keys: number[] = []
  get size() {
    return this.cells.length
  }
  push(cell: number, key: number) {
    const { cells, keys } = this
    let i = cells.length
    while (i > 0) {
      const up = (i - 1) >> 1
      if (keys[up] <= key) break
      cells[i] = cells[up]
      keys[i] = keys[up]
      i = up
    }
    cells[i] = cell
    keys[i] = key
  }
  pop() {
    const { cells, keys } = this
    const top = cells[0]
    const cell = cells.pop()!
    const key = keys.pop()!
    const n = cells.length
    if (n) {
      let i = 0
      for (;;) {
        let down = 2 * i + 1
        if (down >= n) break
        if (down + 1 < n && keys[down + 1] < keys[down]) down++
        if (keys[down] >= key) break
        cells[i] = cells[down]
        keys[i] = keys[down]
        i = down
      }
      cells[i] = cell
      keys[i] = key
    }
    return top
  }
}
