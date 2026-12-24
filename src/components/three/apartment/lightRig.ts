import * as THREE from 'three'
import { naturalWeights, smooth } from './daylight'
import { elevationAt, isLampOn, lightStore, minutesIn, type LightState } from './lightStore'
import type { LightGroup, Lightmaps } from './lightmaps'

/**
 * Turns what the visitor asked for into light, over time.
 *
 * Holds the values that move (how warm each filament is, what time the sky
 * shows, how far the eye has adapted) and steps them once per rendered frame.
 * update() says whether anything is still moving, which is what lets the
 * render loop go back to sleep.
 */

/** Seconds for a bulb to reach full brightness, and to fade. */
const WARM_UP = 0.55
const COOL_DOWN = 0.38
/** Seconds the sky takes to travel to a chosen time, however far it is. */
const SKY_TRAVEL = 2.8
const FADE_IN = 0.5
/** How much daylight a closed cloud cover keeps out. */
const CLOUD_SHADE = 0.4

/**
 * Exposure for a room at MEAN_REFERENCE brightness, and how much of any
 * difference the eye makes up for: 0 would leave the hallway black, 1 would
 * make every room and hour look alike. By day the room is exposed as airy, by
 * night a little under, so that the lamps are what is bright.
 */
const DAY_EXPOSURE = 5.6
const NIGHT_EXPOSURE = 1.7
const ADAPTATION = 0.72
const MEAN_REFERENCE = 0.05
/** How much of additional light survives that, and up to which factor. */
const EXTRA = 0.5
const MOST_EXTRA = 1.6
const EXPOSURE_LIMITS = [0.8, 40] as const
/** How much of the light's own colour the eye takes for white. */
const DAY_BALANCE = 0.45
const NIGHT_BALANCE = 0.24

const FILAMENT_COLD = new THREE.Color(1, 0.42, 0.12)
const white = new THREE.Color(1, 1, 1)

const DAY = 24 * 60
/** Minutes from one time of day to another, the short way round the clock. */
const between = (from: number, to: number) => ((((to - from) % DAY) + DAY * 1.5) % DAY) - DAY / 2
const wrap = (minutes: number) => ((minutes % DAY) + DAY) % DAY

type Lamp = {
  group: LightGroup
  heat: number
  on: boolean
  brightness: number
  /** Moment of the arrival, in seconds, before which it stays dark. */
  after: number
}

export class LightRig {
  readonly lamps = new Map<string, Lamp>()
  /** Clock time the sky is showing, in minutes; trails the store's. */
  minutes: number
  elevation = 0
  /** Share of the sky that is clouded over, 0..1. */
  overcast = 0
  night = 0
  exposure = NIGHT_EXPOSURE
  /** Room the camera stands in, or -1 for the whole flat from above. */
  room = -1
  /** Brightness of each room of the plan. */
  readonly levels: number[] = []
  private usual = 0
  /** What a neutral surface is multiplied by to look white in this light. */
  readonly balance = new THREE.Color(1, 1, 1)
  /** Rough brightness of the composited room; see measure() in lightmaps.ts. */
  mean = MEAN_REFERENCE
  /** Average colour of the light, for surfaces with no lightmap of their own. */
  readonly ambient = new THREE.Color()
  /** Set whenever the lightmap was recomposed; the reflections watch it. */
  revision = 0

  private readonly natural: LightGroup[] = []
  private skyFrom = 0
  private skyTo: number
  private skyClock = 1
  private firstFrame = true
  private lastOvercast = 0
  private waiting = false
  private composed = ''

  constructor(
    readonly maps: Lightmaps,
    private readonly onArrival: () => void
  ) {
    const state = lightStore.get()
    this.minutes = this.skyTo = minutesIn(state)
    for (const group of maps.groups.values()) {
      if (group.kind === 'natural') this.natural.push(group)
      else {
        const on = isLampOn(state, group.id)
        this.lamps.set(group.id, { group, heat: on ? 1 : 0, on, brightness: on ? 1 : 0, after: 0 })
      }
    }
  }

  /** Groups with something to contribute in this state. */
  static needed(maps: Lightmaps, state: LightState, minutes = minutesIn(state)): string[] {
    const weights = naturalWeights(elevationAt(state, minutes))
    return [...maps.groups.values()]
      .filter((g) =>
        g.kind === 'natural' ? weights[g.id as keyof typeof weights] > 0.001 : isLampOn(state, g.id)
      )
      .map((g) => g.id)
  }

  /**
   * The part of those the room cannot be shown without: the sky, and one lamp
   * so that a night is not black. The others light up as they arrive.
   */
  static first(maps: Lightmaps, state: LightState): string[] {
    const needed = LightRig.needed(maps, state)
    const isLamp = (id: string) => maps.groups.get(id)?.kind === 'lamp'
    const lamp = state.lamps.find(({ id }) => needed.includes(id))?.id
    return needed.filter((id) => !isLamp(id) || id === lamp)
  }

  /** Start dark, and let the lamps come on one by one as the room arrives. */
  stagger(from: number, apart: number) {
    let at = from
    for (const { id } of lightStore.get().lamps) {
      const lamp = this.lamps.get(id)
      if (!lamp?.on) continue
      lamp.heat = lamp.brightness = 0
      lamp.after = at
      at += apart
    }
  }

  /** Bring images to the GPU; anything new is faded in by update(). */
  request(ids: string[]) {
    const missing = ids.filter((id) => !this.maps.isLoaded(id))
    if (!missing.length) return Promise.resolve()
    return Promise.all(
      missing.map((id) =>
        this.maps.load(id).then(this.onArrival, (error) => console.warn('Light not loaded:', error))
      )
    )
  }

  /** Advance by dt seconds. True while more frames are needed. */
  update(dt: number, instant: boolean, clock = Infinity): boolean {
    const state = lightStore.get()
    let moving = this.updateSky(state, dt, instant)

    for (const [id, lamp] of this.lamps) {
      const on = isLampOn(state, id)
      if (on && !lamp.on) void this.request([id])
      lamp.on = on
      // A lamp whose light has not arrived yet waits for it, so the shade and
      // the room come up together.
      const goal = on && clock >= lamp.after && this.maps.isLoaded(id) ? 1 : 0
      // Nobody touched a switch, so it should not look as if somebody had.
      const slowly = id in state.touched || state.scrubbing || clock < Infinity ? 1 : 2.6
      const step = instant ? 1 : dt / ((goal ? WARM_UP : COOL_DOWN) * slowly)
      const heat = goal ? Math.min(1, lamp.heat + step) : Math.max(0, lamp.heat - step)
      if (heat !== lamp.heat) moving = true
      lamp.heat = heat
      // Brightness climbs steeply with filament temperature: slow to start,
      // then quick. Cooling runs the same curve backwards and so drops fast
      // and leaves a short red tail.
      lamp.brightness = heat ** 2.4
      lamp.group.weight.copy(FILAMENT_COLD).lerp(white, Math.sqrt(heat)).multiplyScalar(lamp.brightness)
    }

    for (const group of this.maps.groups.values()) {
      if (!this.maps.isLoaded(group.id) || group.ready === 1) continue
      // Lamps bring their own warm-up; a second fade on top would drag.
      group.ready =
        instant || this.firstFrame || group.kind === 'lamp' ? 1 : Math.min(1, group.ready + dt / FADE_IN)
      moving = true
    }

    if (this.weightsChanged()) {
      this.maps.compose()
      this.revision++
      this.measure()
    }

    const goal = this.exposureFor(this.seen())
    if (instant || this.firstFrame) this.exposure = goal
    else {
      // Pupils close faster than they open.
      const rate = goal < this.exposure ? 5 : 2.2
      const next = this.exposure * (goal / this.exposure) ** (1 - Math.exp(-rate * dt))
      this.exposure = Math.abs(next / goal - 1) < 0.004 ? goal : next
      if (this.exposure !== goal) moving = true
    }
    this.firstFrame = false
    return moving
  }

  /** The images behind the sum have changed, though no weight has. */
  recompose() {
    this.composed = ''
  }

  /** After a lost context: start again as if the room had just appeared. */
  restart() {
    this.firstFrame = true
    this.composed = ''
  }

  private updateSky(state: LightState, dt: number, instant: boolean) {
    const goal = minutesIn(state)
    const following = state.chosen === null && Math.abs(between(this.minutes, goal)) < 3
    let moving = false

    if (goal !== this.skyTo) {
      this.skyTo = goal
      if (instant || following) this.minutes = goal
      else {
        this.skyFrom = this.minutes
        this.skyClock = 0
        // The sweep passes through other skies on its way; have them ready.
        this.waiting = !state.scrubbing
        void this.request(this.natural.map((g) => g.id)).then(() => {
          this.waiting = false
          this.onArrival()
        })
      }
    }

    if (this.minutes !== goal) {
      moving = true
      if (state.scrubbing) {
        const next = wrap(this.minutes + between(this.minutes, goal) * (1 - Math.exp(-14 * dt)))
        this.minutes = Math.abs(between(next, goal)) < 0.5 ? goal : next
        this.skyFrom = this.minutes
        this.skyClock = 0
      } else if (!this.waiting) {
        this.skyClock = Math.min(1, this.skyClock + dt / SKY_TRAVEL)
        const t = this.skyClock * this.skyClock * (3 - 2 * this.skyClock)
        this.minutes = this.skyClock >= 1 ? goal : wrap(this.skyFrom + between(this.skyFrom, goal) * t)
      }
    }

    const elevation = elevationAt(state, this.minutes)
    const sky = Math.abs(this.overcast - this.lastOvercast) > 0.001
    if (Math.abs(elevation - this.elevation) > 0.02 || sky || this.firstFrame) {
      this.lastOvercast = this.overcast
      if (!this.firstFrame && Math.abs(elevation - this.elevation) > 1e-3) moving = true
      this.elevation = elevation
      const weights = naturalWeights(elevation)
      for (const group of this.natural) {
        const w = (weights[group.id as keyof typeof weights] ?? 0) * (group.id === 'night' ? 1 : 1 - CLOUD_SHADE * this.overcast)
        if (w > 0.001 && !this.maps.isLoaded(group.id)) void this.request([group.id])
        group.weight.setRGB(w, w, w)
      }
      this.night = 1 - smooth(-7, 3, elevation)
    }
    return moving
  }

  /** Movement is not always light: only add the maps up again if it is. */
  private weightsChanged() {
    let key = ''
    for (const { weight, ready } of this.maps.groups.values()) {
      if (ready) key += `${weight.r * ready},${weight.g * ready},${weight.b * ready};`
      else key += ';'
    }
    if (key === this.composed) return false
    this.composed = key
    return true
  }

  private measure() {
    let mean = this.maps.makeshift
    this.ambient.setScalar(mean)
    for (const g of this.maps.groups.values()) {
      if (!g.mean || !g.ready) continue
      const share = g.mean * g.ready
      mean += share * (g.weight.r * 0.2126 + g.weight.g * 0.7152 + g.weight.b * 0.0722)
      this.ambient.r += share * g.weight.r * g.color[0]
      this.ambient.g += share * g.weight.g * g.color[1]
      this.ambient.b += share * g.weight.b * g.color[2]
    }
    this.mean = Math.max(mean, 1e-5)

    const { r, g: green, b } = this.ambient
    const level = Math.max(r * 0.2126 + green * 0.7152 + b * 0.0722, 1e-6)
    const amount = DAY_BALANCE + (NIGHT_BALANCE - DAY_BALANCE) * this.night
    const undo = (c: number) => (level / Math.max(c, level * 0.1)) ** amount
    this.balance.setRGB(undo(r), undo(green), undo(b))
  }

  /**
   * Brightness of what is in view: this room, and a little of the others. Also
   * notes how much of it is usual for the hour, that is, without the lamps
   * that somebody had to switch on.
   */
  private seen() {
    this.levels.fill(this.maps.makeshift)
    this.usual = this.maps.makeshift
    const { lamps } = lightStore.get()
    for (const { id, rooms, weight, ready } of this.maps.groups.values()) {
      if (!ready) continue
      const w = ready * (weight.r * 0.2126 + weight.g * 0.7152 + weight.b * 0.0722)
      rooms.forEach((level, i) => {
        this.levels[i] = (this.levels[i] ?? this.maps.makeshift) + w * level
      })
      const lamp = this.lamps.has(id) && lamps.find((l) => l.id === id)
      const expected = lamp === false ? 1 : lamp?.evening ? this.night : 0
      this.usual += w * expected * this.inView(rooms)
    }
    if (!this.levels.length) return this.mean
    return Math.max(this.inView(this.levels), 1e-5)
  }

  private inView(levels: number[]) {
    const all = levels.reduce((sum, level) => sum + level, 0) / Math.max(1, levels.length)
    return 0.85 * (levels[this.room] ?? levels[0] ?? 0) + 0.15 * all
  }

  private exposureFor(mean: number) {
    const base = DAY_EXPOSURE + (NIGHT_EXPOSURE - DAY_EXPOSURE) * this.night
    // Left alone, the eye would cancel most of what a switch does. More light
    // than the hour brings by itself is allowed to look like more light.
    const extra = Math.min(MOST_EXTRA, (mean / Math.max(this.usual, 1e-6)) ** EXTRA)
    const wanted = base * (MEAN_REFERENCE / mean) ** ADAPTATION * Math.max(1, extra)
    return THREE.MathUtils.clamp(wanted, ...EXPOSURE_LIMITS)
  }
}
