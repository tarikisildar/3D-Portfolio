import type { Downloads } from './downloads'
import type { Axes, Fit, Insets, Vec } from './overview'

/**
 * The script in the page, run while the browser is still reading the HTML.
 *
 * It does the three things that cannot wait for React: put the drawn floor plan
 * where the overview camera will show the real walls on this very screen, give
 * the sheet its night colours if it is night in Nuremberg, and start the
 * downloads. Then it moves the pen along with them.
 *
 * `early` is copied into the page as text, so it must not refer to anything
 * outside itself: what it needs comes in through its two arguments.
 */

type File = [url: string, size: number]
export type EarlyView = { fov: number; axes: Axes; heading: number }
export type EarlyData = {
  /** The chapter this page was made for. */
  id: string
  /** Rooms of the other chapters, for links that open one of them. */
  others: Record<string, File | null>
  /** Which way their overviews look, for the north point. */
  headings: Record<string, { wide: number; tall: number; short?: number } | null>
  /** Those of them that follow the time of day. */
  baked: string[]
  model: File
  light: File
  /** Light maps by group: whole and half size, for browsers with AVIF and without. */
  maps: Record<string, { avif: [File, File]; other: [File, File] }>
  /** In the order they come on, and whether they do so by themselves. */
  lamps: [id: string, evening: boolean][]
  wide: EarlyView
  tall: EarlyView
  short?: EarlyView
  points: Vec[]
  /** From the drawing as it is in the HTML back to metres on the floor. */
  undo: number[]
  /** Colours of the sheet by day, at dusk and by night, as 0..255. */
  paper: [Vec, Vec, Vec]
}
export type EarlyTools = {
  createDownloads: () => Downloads
  fovForAspect: (fov: number, aspect: number) => number
  fitCamera: (axes: Axes, points: Vec[], fov: number, width: number, height: number, insets: Insets) => Fit
  floorToScreen: (axes: Axes, fit: Fit, width: number, height: number) => number[]
  overviewInsets: (width: number, sheet?: { left: number; bottom: number }) => Insets
  pickAngle: <T>(angles: { wide: T; tall: T; short?: T }, width: number, height: number, insets: Insets) => T
  sunHeight: (time: number) => number
  readsAvif: () => Promise<boolean>
}

export type Early = {
  downloads: Downloads
  /** Small maps for now: a phone, or a slow connection. */
  half: boolean
  /** Whether the light maps can be had as AVIF. */
  avif: Promise<boolean>
  /** Give the plan up: the room has taken its place, or never will. */
  stop: () => void
  /** Finish drawing at once. */
  hurry: () => void
  /** How much of the plan is on the sheet, 0..1. */
  pen: () => number
}

declare global {
  interface Window {
    __early?: Early
  }
}

/** Height of the sun over Nuremberg in degrees, to a fraction of a degree. */
export function sunHeight(time: number) {
  const rad = Math.PI / 180
  const days = time / 864e5 - 10957.5
  const g = (357.529 + 0.98560028 * days) * rad
  const l = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad
  const tilt = 23.437 * rad
  const right = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l))
  const down = Math.asin(Math.sin(tilt) * Math.sin(l))
  const hour = (280.46062 + 360.98564737 * days + 11.08) * rad - right
  const at = 49.45 * rad
  return Math.asin(Math.sin(at) * Math.sin(down) + Math.cos(at) * Math.cos(down) * Math.cos(hour)) / rad
}

export function early(data: EarlyData, tools: EarlyTools) {
  const root = document.currentScript!.parentElement!
  const svg = root.querySelector('[data-plan] svg')
  const percent = root.querySelector('[data-percent]')
  if (!svg) return
  const smooth = (from: number, to: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
    return t * t * (3 - 2 * t)
  }
  const downloads = tools.createDownloads()
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches

  // ---------------------------------------------------------------- downloads
  const line = (navigator as { connection?: { saveData?: boolean; downlink?: number } }).connection
  const slow = Boolean(line && (line.saveData || (line.downlink || 10) < 4))
  // The same phones as prefersSmallMaps() in lightmaps.ts.
  const memory = (navigator as { deviceMemory?: number }).deviceMemory || 0
  const phone =
    matchMedia('(pointer: coarse)').matches && (Math.min(screen.width, screen.height) < 600 || memory <= 4)
  const half = phone || slow
  const avif = tools.readsAvif()
  const get = (file: File, first: boolean) => {
    downloads.get(file[0], file[1], first).catch(() => {})
  }

  const query = new URLSearchParams(location.search)
  const era = query.get('era')
  const elsewhere = era && era !== data.id && era in data.others ? era : null
  // A link may ask for another time of day, and for lamps; see viewLink.ts.
  let time = Date.now()
  const asked = /^([01]\d|2[0-3])([0-5]\d)$/.exec(query.get('time') || '')
  if (asked) {
    const clock = new Date(time).toLocaleTimeString('en-GB', { timeZone: 'Europe/Berlin' }).split(':')
    time += ((+asked[1] - +clock[0]) * 60 + +asked[2] - +clock[1]) * 6e4
  }
  const sun = tools.sunHeight(time)

  // ------------------------------------------------------------------ night
  // A room lit in real time, or none, is on daylight paper whatever the hour.
  if ('WebGL2RenderingContext' in window && (!elsewhere || data.baked.indexOf(elsewhere) >= 0)) {
    // The colours drawPaper() in apartmentView.ts will paint behind the room.
    const night = 1 - smooth(-7, 3, sun)
    const from = night < 0.5 ? 0 : 1
    const linear = (v: number) => (v <= 10.31 ? v / 3294.6 : Math.pow((v / 255 + 0.055) / 1.055, 2.4))
    const paper = data.paper[from].map((v, i) => {
      const x = linear(v) + (linear(data.paper[from + 1][i]) - linear(v)) * (night * 2 - from)
      return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055))
    })
    root.style.setProperty('--sheet-paper', 'rgb(' + paper.join() + ')')
    if (night > 0.62) {
      root.setAttribute('data-night', '')
      const bar = document.querySelector('.site-topbar')
      if (bar) bar.setAttribute('data-night', '')
    }
  }

  if (elsewhere) {
    // Another place: the page turns to it as soon as React is there.
    root.setAttribute('data-era', elsewhere)
    // Until then these two would tell the story of the wrong one; globals.css
    // keeps them back.
    if (/^\/(about\/?)?$/.test(location.pathname)) root.setAttribute('data-era-page', '')
    const room = data.others[elsewhere]
    if (room) get(room, true)
  } else if ('WebGL2RenderingContext' in window) {
    const chosen = query.get('lamps')
    get(data.model, true)
    get(data.light, true)
    // As in daylight.ts and lightStore.ts. A wrong guess costs one request.
    const wanted: string[] = []
    if (smooth(-2, 9, sun) > 0.03) wanted.push('day')
    if (smooth(-9, -2, sun) * (1 - smooth(3, 10, sun)) > 0.001) wanted.push('dusk')
    if (smooth(-9, -1, sun) < 0.999) wanted.push('night')
    const dark = 1 - smooth(-6, 4, sun)
    const lit = data.lamps.filter(
      (lamp, i) =>
        chosen ? chosen.split(',').indexOf(lamp[0]) >= 0 : lamp[1] && dark > 0.2 + (0.36 * i) / Math.max(1, data.lamps.length - 1)
    )
    if (lit.length) wanted.push(lit[0][0])
    const getMap = (id: string, first: boolean) =>
      avif.then((can) => {
        const files = data.maps[id]
        if (files) get(files[can ? 'avif' : 'other'][half ? 1 : 0], first)
      })
    wanted.forEach((id) => getMap(id, true))
    // The other lamps come on as they arrive, so they can come after the room.
    downloads.get(data.model[0], data.model[1]).then(
      () => lit.slice(1).forEach((lamp) => getMap(lamp[0], false)),
      () => {}
    )
  }

  // ------------------------------------------------------------------- framing
  // The lines are in the HTML as one particular screen would show them. The
  // floor is flat, so a single matrix takes every point of them to this one.
  const drawn: [Element, string, string][] = []
  svg.querySelectorAll('[d]').forEach((el) => drawn.push([el, 'd', el.getAttribute('d')!]))
  svg.querySelectorAll('[transform]').forEach((el) =>
    drawn.push([el, 'transform', el.getAttribute('transform')!])
  )
  const place = () => {
    const width = root.clientWidth
    const height = root.clientHeight
    if (!width || !height) return
    const insets = tools.overviewInsets(width)
    const view = tools.pickAngle(data, width, height, insets)
    const fov = tools.fovForAspect(view.fov, width / height)
    const fit = tools.fitCamera(view.axes, data.points, fov, width, height, insets)
    const a = tools.floorToScreen(view.axes, fit, width, height)
    const b = data.undo
    const m = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
      const r = i - (i % 3)
      return a[r] * b[i % 3] + a[r + 1] * b[3 + (i % 3)] + a[r + 2] * b[6 + (i % 3)]
    })
    for (const [el, name, value] of drawn) {
      el.setAttribute(
        name,
        value.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, sx, sy) => {
          const x = +sx
          const y = +sy
          const w = m[6] * x + m[7] * y + m[8]
          return (
            ((m[0] * x + m[1] * y + m[2]) / w).toFixed(1) + ' ' + ((m[3] * x + m[4] * y + m[5]) / w).toFixed(1)
          )
        })
      )
    }
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
    const turned = elsewhere ? data.headings[elsewhere] : null
    const heading = turned ? tools.pickAngle(turned, width, height, insets) : elsewhere ? 0 : view.heading
    root.style.setProperty('--sheet-heading', -heading + 'deg')
  }
  place()
  // The window can change, and so can the height the page gives the stage.
  const watch = 'ResizeObserver' in window ? new ResizeObserver(place) : null
  if (watch) watch.observe(root)

  // ----------------------------------------------------------------------- pen
  // The outer walls take no download, only drawing. Everything after them
  // waits for as much of the room to be here.
  const FREE = 0.3
  let pen = still ? 1 : 0
  let rate = 1.1
  let last = 0
  let shown = -1
  let running = true
  const tick = (now: number) => {
    if (!running) return
    const step = last ? Math.min(0.05, (now - last) / 1000) : 0
    last = now
    const progress = downloads.progress()
    if (!still) {
      const next = Math.min(rate > 2 ? 1 : FREE + (1 - FREE) * progress, pen + step * rate)
      if (next > pen) pen = next
      root.style.setProperty('--drawn', pen.toFixed(4))
    }
    const whole = Math.floor(progress * 100)
    if (percent && whole !== shown) percent.textContent = (shown = whole) + ' %'
    requestAnimationFrame(tick)
  }
  root.setAttribute('data-drawing', '')
  tick(0)

  window.__early = {
    downloads,
    half,
    avif,
    stop() {
      running = false
      if (watch) watch.disconnect()
    },
    hurry() {
      rate = 6
    },
    pen: () => pen,
  }
}
