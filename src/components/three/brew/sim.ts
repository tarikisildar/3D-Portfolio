/**
 * A pour-over, as plain arithmetic: what is on the scale, how hot the water
 * is, where on the grounds it has landed. No three and no DOM in here, so a
 * whole brew can be played through in a script.
 *
 * Grams, degrees Celsius, centimetres and seconds. Waiting is compressed: from
 * the first water on, the brew's own clock runs CLOCK times faster than ours,
 * and the kettle and the grinder take their time from what is pleasant.
 */

export const DOSE = 30
export const HOT = 95
export const BLOOM = 60
export const HALFWAY = 280
export const TOTAL = 500
export const CLOCK = 4

/** Grams in the gooseneck when it is full, and beans in the bag. */
export const JUG = 600
const BAG = 45
/** Turns of the crank for 30 grams. The real thing takes nearer sixty. */
const TURNS = 9
/** Seconds the coffee is left alone after the first water. */
const REST = 8
/** Radius of the coffee bed, and how finely the water on it is counted. */
export const BED = 3.6
export const CELLS = 40
/** Volume of a cone as steep as a V60 is this times its height cubed. */
const CONE = 0.349
/** What the grounds hold back between them before any water stands on top. */
const PORES = 20

export type Stage =
  | 'weigh'
  | 'load'
  | 'switch'
  | 'grind'
  | 'heat'
  | 'fill'
  | 'filter'
  | 'grounds'
  | 'bloom'
  | 'rest'
  | 'first'
  | 'second'
  | 'drain'
  | 'done'

/** What there is to take hold of. */
export type Thing = 'bag' | 'cup' | 'kettle' | 'crank' | 'paper' | 'jar' | 'pour'

export type Happening =
  | 'bean'
  | 'beans'
  | 'on'
  | 'off'
  | 'boiled'
  | 'set'
  | 'paper'
  | 'grounds'
  | 'tare'
  | 'drip'
  | 'done'

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const damp = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt)
/** Height of the surface of so many millilitres in the cone. */
export const levelOf = (volume: number) => Math.cbrt(Math.max(0, volume) / CONE)

export type Verdict = {
  dose: number
  temperature: number
  bloom: number
  total: number
  /** Of the brew's own clock. */
  seconds: number
  pour: 'even' | 'fair' | 'middle' | 'edge' | 'left' | 'right' | 'back' | 'front'
  /** Whether the first water went in the middle. */
  middle: boolean
  /** Spread of the water over the bed: 0 is the same everywhere. */
  spread: number
}

export class Sim {
  stage: Stage = 'weigh'
  /** Seconds in this stage. */
  since = 0
  /** What has happened since the last frame, for the sounds. */
  happened: Happening[] = []

  // The scale
  /** What the display says, on its way to what lies on the scale. */
  shown = 0
  private drift = 0

  // Beans
  /** How far the bag is tipped. */
  tilt = 0
  /** Beans that have left the bag, and those that have arrived. */
  poured = 0
  landed = 0
  private due = 0
  private falling: number[] = []
  weight = 0
  private readonly masses: number[]

  /** Bringing one thing to another: how far along, and then how far tipped out. */
  carry = 0
  tip = 0
  private carried = false

  // The grinder
  /** Radians turned altogether, and right now per second. */
  turned = 0
  spin = 0
  private wanted = 0
  ground = 0

  // The kettle
  heating = false
  /** It has been switched on at least once. */
  lit = false
  temperature = 19
  /** What it was when it went into the gooseneck. */
  used = 0
  lean = 0
  jug = 0

  // The pour
  /** Where the water lands, and where the hand wants it. */
  at = { x: 0, y: 0 }
  aim = { x: 0, y: 0 }
  /** Grams per second leaving the spout, and arriving. */
  flow = 0
  landing = 0
  private held = 0
  water = 0
  bloomed = 0
  /** Free water in the cone, and coffee in the carafe. */
  standing = 0
  coffee = 0
  private taken = 0
  clock = 0
  /** Bubbles, 0 to 1. */
  gas = 0
  /** Direct water per cell, how damp it looks, and how deep the stream has dug. */
  readonly rain = new Float32Array(CELLS * CELLS)
  readonly damp = new Float32Array(CELLS * CELLS)
  readonly dug = new Float32Array(CELLS * CELLS)
  /** Goes up whenever those change. */
  revision = 0
  private opening = { grams: 0, radius: 0 }
  private pause = 0
  private drip = 0

  /** What is being held down. */
  private hands = new Set<Thing>()

  constructor(private readonly random: () => number = Math.random) {
    this.masses = Array.from({ length: 420 }, () => 0.115 + 0.03 * random())
  }

  // --------------------------------------------------------------- hands

  hold(thing: Thing, on: boolean) {
    if (on) this.hands.add(thing)
    else this.hands.delete(thing)
    // A tap shakes a few loose, however short it is.
    if (on && thing === 'bag' && this.stage === 'weigh') this.due = Math.max(this.due, 5.2)
  }
  letGo() {
    this.hands.clear()
    this.wanted = 0
  }
  isHeld = (thing: Thing) => this.hands.has(thing)

  /** A click, a tap or Enter on something. */
  tap(thing: Thing) {
    if (thing === 'cup' && this.stage === 'weigh' && this.weight >= 1) this.go('load')
    if (thing === 'kettle') {
      if (this.stage === 'switch' || this.stage === 'grind' || this.stage === 'heat') this.press()
    } else if ((thing === 'cup' && this.stage === 'load') || (thing === 'paper' && this.stage === 'filter') || (thing === 'jar' && this.stage === 'grounds'))
      this.carried = true
  }

  /** Dragging something towards where it goes, 0 to 1. */
  drag(share: number) {
    if (!this.carried && this.carries()) this.carry = clamp(share)
  }
  /** Let go of it: from halfway on it finds its own way. */
  drop() {
    if (this.carries() && this.carry > 0.4) this.carried = true
  }
  private carries = () => this.stage === 'load' || this.stage === 'filter' || this.stage === 'grounds'

  /** The switch on the kettle. */
  press() {
    if (this.stage === 'fill' && this.jug > 0) return
    this.heating = !this.heating
    this.lit = true
    this.happened.push(this.heating ? 'on' : 'off')
    if (this.stage === 'switch') this.go('grind')
    else if (this.stage === 'heat' && !this.heating) this.go('fill')
    else if (this.stage === 'fill' && this.heating) this.go('heat')
  }

  /** The crank, in radians per second, either way round. */
  crank(speed: number) {
    this.wanted = clamp(Math.abs(speed), 0, 11)
  }

  steer(x: number, y: number) {
    const far = Math.hypot(x, y)
    const most = BED * 0.94
    const k = far > most ? most / far : 1
    this.aim.x = x * k
    this.aim.y = y * k
  }

  // ---------------------------------------------------------------- time

  private go(stage: Stage) {
    this.stage = stage
    this.since = 0
    this.pause = 0
    this.hands.clear()
    this.carry = this.tip = 0
    this.carried = false
    this.wanted = 0
    // Every round starts in the middle.
    if (stage === 'first' || stage === 'second') this.aim.x = this.aim.y = 0
    if (stage === 'bloom') {
      this.happened.push('tare')
      this.aim.x = this.aim.y = this.at.x = this.at.y = 0
    }
  }

  /** One frame of it. False when nothing is moving and nothing will by itself. */
  step(dt: number): boolean {
    this.since += dt
    const busy = [this.beans(dt), this.carrying(dt), this.grinding(dt), this.kettle(dt), this.brewing(dt), this.scale(dt)]
    return busy.some(Boolean) || this.hands.size > 0
  }

  private beans(dt: number) {
    const tipping = this.stage === 'weigh' && this.hands.has('bag') && this.poured < BAG / 0.13
    this.tilt = tipping ? Math.min(1, this.tilt + dt / 1.5) : Math.max(0, this.tilt - dt / 0.3)
    if (this.stage !== 'weigh') return this.tilt > 0
    if (this.tilt > 0.12) this.due += (4 + 78 * this.tilt ** 2) * dt * (tipping ? 1 : 0.4)
    while (this.due >= 1 && this.poured < this.masses.length - 1 && this.poured * 0.13 < BAG) {
      this.due--
      this.poured++
      this.falling.push(0.3 + 0.07 * this.random())
    }
    if (!tipping && this.tilt <= 0) this.due = 0
    const before = this.falling.length
    this.falling = this.falling.map((left) => left - dt).filter((left) => left > 0)
    const arrived = before - this.falling.length
    for (let i = 0; i < arrived; i++) this.weight += this.masses[this.landed++]
    if (arrived) {
      this.happened.push(arrived > 3 ? 'beans' : 'bean')
      this.drift += arrived * 0.9
    }
    return this.tilt > 0 || this.falling.length > 0
  }

  private carrying(dt: number) {
    if (!this.carries()) return false
    if (this.carried && this.carry < 1) this.carry = Math.min(1, this.carry + dt / 0.85)
    if (this.carry < 1 || !this.carried) {
      // Not brought far enough: it goes back where it was.
      if (!this.carried && this.carry > 0 && !this.hands.size) this.carry = Math.max(0, this.carry - dt * 2.5)
      return this.carried || this.carry > 0
    }
    if (this.tip === 0) this.happened.push(this.stage === 'filter' ? 'paper' : this.stage === 'load' ? 'beans' : 'grounds')
    this.tip = Math.min(1, this.tip + dt / (this.stage === 'filter' ? 0.7 : 1.1))
    if (this.tip === 1) this.go(this.stage === 'load' ? 'switch' : this.stage === 'filter' ? 'grounds' : 'bloom')
    return true
  }

  private grinding(dt: number) {
    // Beans resist, and a little unevenly.
    const grip = 0.8 + 0.2 * Math.sin(this.turned * 5.3) * Math.sin(this.turned * 1.7)
    const goal = this.stage === 'grind' ? (this.hands.has('crank') ? this.wanted : 0) * grip : 0
    this.spin = damp(this.spin, goal, goal > this.spin ? 7 : 12, dt)
    if (this.spin < 0.02) this.spin = 0
    this.turned += this.spin * dt
    if (this.stage !== 'grind') return this.spin > 0
    const turns = TURNS * clamp(this.weight / DOSE, 0.4, 1.4)
    this.ground = Math.min(1, this.ground + (this.spin * dt) / (Math.PI * 2 * turns))
    if (this.ground >= 1) this.go(this.heating ? 'heat' : 'fill')
    return this.spin > 0
  }

  private kettle(dt: number) {
    const { temperature: t } = this
    if (this.heating) {
      // Quick at first; the last stretch is slow enough to catch.
      this.temperature = Math.min(100, t + (t < 78 ? 6.2 : 2.1) * dt)
      if (this.temperature >= 100) {
        this.heating = false
        this.happened.push('boiled')
        if (this.stage === 'heat') this.go('fill')
      }
    } else if (t > 19) this.temperature = Math.max(19, t - (t > 96 ? 0.45 : 0.06) * dt)
    const pouring = this.stage === 'fill' && this.hands.has('kettle') && this.jug < JUG
    this.lean = damp(this.lean, pouring ? 1 : 0, pouring ? 5 : 7, dt)
    if (this.lean < 0.004) this.lean = 0
    if (this.stage === 'fill') {
      if (this.lean > 0.6 && this.jug < JUG) {
        if (!this.jug) this.used = this.temperature
        this.jug = Math.min(JUG, this.jug + 250 * ((this.lean - 0.6) / 0.4) * dt)
      }
      if (this.jug >= JUG && this.lean < 0.05) {
        this.go('filter')
        this.happened.push('set')
      }
    }
    // Cooling alone is not worth a frame.
    return this.heating || this.lean > 0
  }

  private brewing(dt: number) {
    const { stage } = this
    const pouring = stage === 'bloom' || stage === 'first' || stage === 'second'
    const hand = pouring && this.hands.has('pour') && this.water < JUG - 5
    this.held = hand ? this.held + dt : 0
    // A thin stream at first, and more the longer it is held.
    const goal = hand ? 9 + 12 * clamp((this.held - 0.6) / 2.4) : 0
    this.flow = damp(this.flow, goal, hand ? 6 : 14, dt)
    if (this.flow < 0.05) this.flow = 0
    this.landing = damp(this.landing, this.flow, 11, dt)
    if (this.landing < 0.06 && !this.flow) this.landing = 0
    this.at.x = damp(this.at.x, this.aim.x, 9, dt)
    this.at.y = damp(this.at.y, this.aim.y, 9, dt)

    if (this.landing) this.wet(this.landing * dt)
    // What the coffee drinks, it keeps.
    const thirst = this.weight * 2
    if (this.landing) {
      const grams = this.landing * dt
      this.water += grams
      const drunk = Math.min(grams * 0.75, thirst - this.taken)
      this.taken += drunk
      this.standing += grams - drunk
    }
    const out = Math.min(this.standing, (1 + 0.17 * this.standing) * (stage === 'drain' ? 1.5 : 1) * dt)
    this.standing -= out
    this.coffee += out
    this.drip += out
    if (this.drip > 7) {
      this.drip = 0
      this.happened.push('drip')
    }
    if (this.water > 0 && stage !== 'done') this.clock += dt * CLOCK

    const flooded = this.deep > 0.15
    if (this.landing || flooded || this.gas > 0) this.soak(dt, flooded)
    const fizz = stage === 'rest' ? Math.min(1, this.since / 1.2) * clamp((REST + 1 - this.since) / 4) : stage === 'bloom' ? 0.35 * clamp(this.water / 40) : 0
    this.gas = damp(this.gas, fizz, 3, dt)
    if (this.gas < 0.01 && !fizz) this.gas = 0

    this.pause = hand ? 0 : this.pause + dt
    if (stage === 'bloom' && this.water > BLOOM * 0.7 && this.pause > 0.55) {
      this.bloomed = this.water
      this.go('rest')
    } else if (stage === 'rest' && this.since > REST) {
      // Somebody who emptied the kettle in one go has nothing left to do.
      this.go(this.water >= TOTAL - 12 ? 'drain' : this.water >= HALFWAY - 30 ? 'second' : 'first')
    } else if (stage === 'first' && this.water > HALFWAY - 30 && this.pause > 0.55) this.go(this.water >= TOTAL - 12 ? 'drain' : 'second')
    else if (stage === 'second' && this.water >= TOTAL - 12 && this.pause > 0.55) this.go('drain')
    else if (stage === 'drain' && this.standing < 5) {
      this.go('done')
      this.happened.push('done')
    }
    return Boolean(this.flow || this.landing || this.gas || (this.standing > 0.4 && this.water) || stage === 'rest' || stage === 'drain')
  }

  /** Centimetres of water above the coffee. */
  get deep() {
    return Math.max(0, this.level - levelOf(this.bedVolume))
  }
  /** Height of whatever is the surface in the cone, from its point. */
  get level() {
    return levelOf(this.bedVolume + Math.max(0, this.standing - PORES))
  }
  get bedVolume() {
    return this.weight * (2.6 + 0.3 * clamp(this.taken / Math.max(1, this.weight * 2)))
  }

  private wet(grams: number) {
    const { x, y } = this.at
    if (this.opening.grams < 10) {
      this.opening.grams += grams
      this.opening.radius += grams * Math.hypot(x, y)
    }
    const cell = (2 * BED) / CELLS
    const reach = 1.6
    const shallow = 1 - clamp(this.deep / 1.2)
    let sum = 0
    const hits: [number, number][] = []
    const from = (v: number) => Math.max(0, Math.floor((v - reach + BED) / cell))
    const to = (v: number) => Math.min(CELLS - 1, Math.ceil((v + reach + BED) / cell))
    for (let j = from(y); j <= to(y); j++)
      for (let i = from(x); i <= to(x); i++) {
        const dx = (i + 0.5) * cell - BED - x
        const dy = (j + 0.5) * cell - BED - y
        const w = Math.exp(-(dx * dx + dy * dy) / 0.5)
        if (w < 0.01) continue
        hits.push([j * CELLS + i, w])
        sum += w
      }
    for (const [i, w] of hits) {
      this.rain[i] += (grams * w) / sum
      this.dug[i] = Math.min(0.9, this.dug[i] + grams * w * 0.035 * shallow)
    }
  }

  /** Damp creeps outwards, holes fill up again, and standing water wets everything. */
  private soak(dt: number, flooded: boolean) {
    const { damp, dug, rain } = this
    const n = CELLS
    const creep = Math.min(0.2, dt * 2.4)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i
        const goal = flooded ? 1 : Math.min(1, rain[k] * 14)
        if (goal > damp[k]) damp[k] += (goal - damp[k]) * Math.min(1, dt * (flooded ? 2 : 9))
        const next = i + 1 < n ? damp[k + 1] : 0
        const below = j + 1 < n ? damp[k + n] : 0
        const most = Math.max(next, below) - damp[k]
        if (most > 0.25) damp[k] += (most - 0.25) * creep
        if (i && damp[k - 1] - damp[k] > 0.25) damp[k] += (damp[k - 1] - damp[k] - 0.25) * creep
        if (j && damp[k - n] - damp[k] > 0.25) damp[k] += (damp[k - n] - damp[k] - 0.25) * creep
        if (dug[k]) dug[k] *= 1 - Math.min(1, dt * (flooded ? 0.5 : 0.12))
      }
    this.revision++
  }

  private scale(dt: number) {
    // Up to the moment it is set to nought again, what was left on it shows.
    const goal = this.stage === 'weigh' ? this.weight : this.water
    this.drift += ((goal - this.shown) * 90 - this.drift * 13) * dt
    this.shown += this.drift * dt
    if (Math.abs(goal - this.shown) < 0.04 && Math.abs(this.drift) < 0.3) {
      this.shown = goal
      this.drift = 0
      return false
    }
    return true
  }

  // -------------------------------------------------------------- looking back

  /** How the water was spread, measured where it landed. */
  private pattern(): Pick<Verdict, 'pour' | 'spread'> {
    const cell = (2 * BED) / CELLS
    let n = 0
    let sum = 0
    let squares = 0
    let mx = 0
    let my = 0
    const inner = { n: 0, sum: 0 }
    const outer = { n: 0, sum: 0 }
    for (let j = 0; j < CELLS; j++)
      for (let i = 0; i < CELLS; i++) {
        const x = (i + 0.5) * cell - BED
        const y = (j + 0.5) * cell - BED
        const r = Math.hypot(x, y) / BED
        // The rim gets what runs down the paper.
        if (r > 0.85) continue
        const w = this.rain[j * CELLS + i]
        n++
        sum += w
        squares += w * w
        mx += w * x
        my += w * y
        const ring = r < 0.45 ? inner : outer
        ring.n++
        ring.sum += w
      }
    const mean = sum / n || 1e-6
    const spread = Math.sqrt(Math.max(0, squares / n - mean * mean)) / mean
    const [x, y] = [mx / (sum || 1) / BED, my / (sum || 1) / BED]
    const share = inner.sum / inner.n / Math.max(1e-6, outer.sum / outer.n)
    // Half the bed watered and the other half dry would be 0.42.
    const pour =
      Math.hypot(x, y) > 0.32
        ? Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'back' : 'front'
        : share > 5 ? 'middle'
        : share < 0.3 ? 'edge'
        : spread < 0.75 ? 'even'
        : 'fair'
    return { pour, spread }
  }

  verdict(): Verdict {
    return {
      dose: this.weight,
      temperature: Math.round(this.used),
      bloom: this.bloomed,
      total: this.water,
      seconds: this.clock,
      middle: this.opening.radius / (this.opening.grams || 1) < BED * 0.4,
      ...this.pattern(),
    }
  }
}
