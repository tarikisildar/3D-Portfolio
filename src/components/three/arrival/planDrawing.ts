import type { Chapter, OverviewAngle, Rect } from '@/data/chapters'
import { chapters } from '@/data/chapters'
import { lightFile, packedFile, roomFile, type RoomFile } from '@/data/chapters/files'
import type { EarlyData, EarlyView } from './early'
import {
  axesFor,
  fitCamera,
  floorToScreen,
  fovForAspect,
  anglesOf,
  overviewInsets,
  overviewPoints,
} from './overview'
import { PAPER } from './paper'
import styles from './StageSheet.module.css'

/**
 * The floor plan as SVG, in the perspective of the overview camera.
 *
 * Written out on the server for a screen of REFERENCE size. The script in the
 * page (early.ts) moves every point to where it belongs on the real screen;
 * without JavaScript the drawing is simply scaled to fit.
 */
const REFERENCE = { width: 1440, height: 594 }

type Room = NonNullable<Chapter['baked']>
type Point = [number, number]

const corners = ([x0, z0, x1, z1]: Rect): Point[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]

/** 3x3 by rows. */
function inverse(m: number[]) {
  const [a, b, c, d, e, f, g, h, i] = m
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  return [
    e * i - f * h, c * h - b * i, b * f - c * e,
    f * g - d * i, a * i - c * g, c * d - a * f,
    d * h - e * g, b * g - a * h, a * e - b * d,
  ].map((v) => v / det)
}

function matrixFor(overview: NonNullable<Room['overview']>) {
  const { width, height } = REFERENCE
  const axes = axesFor(overview.wide)
  const fov = fovForAspect(overview.wide.fov, width / height)
  const fit = fitCamera(axes, overviewPoints(overview, overview.wide), fov, width, height, overviewInsets(width))
  return floorToScreen(axes, fit, width, height)
}

/** The strokes, in the order a draughtsman would make them. */
export function drawPlan(chapter: Chapter) {
  const { plan, overview } = chapter.baked ?? {}
  if (!plan || !overview) return ''
  const m = matrixFor(overview)
  const at = ([x, z]: Point) => {
    const w = m[6] * x + m[7] * z + m[8]
    return `${((m[0] * x + m[1] * z + m[2]) / w).toFixed(1)} ${((m[3] * x + m[4] * z + m[5]) / w).toFixed(1)}`
  }
  const trace = (points: Point[], close = false) => `M${points.map(at).join('L')}${close ? 'Z' : ''}`

  const out: string[] = []
  /**
   * A run of strokes between two moments of the drawing, 0..1, each starting a
   * little after the last. `pens` is how many are on the paper at a time.
   */
  const strokes = (from: number, to: number, kind: string, paths: string[], pens = 4) => {
    const length = ((to - from) * pens) / (paths.length + pens - 1)
    paths.forEach((d, i) => {
      const start = from + (i * length) / pens
      out.push(
        `<path class="${kind}" pathLength="1" style="--a:${+start.toFixed(3)};--l:${+length.toFixed(3)}" d="${d}"/>`
      )
    })
  }

  const [x0, z0, x1, z1] = plan.extent
  const isOuter = (r: Rect) => r[0] <= x0 || r[1] <= z0 || r[2] >= x1 || r[3] >= z1
  const wall = (r: Rect) => trace(corners(r), true)
  // Clockwise round the building, so that the pens chase each other.
  const middle = [(x0 + x1) / 2, (z0 + z1) / 2]
  const round = (r: Rect) => Math.atan2((r[1] + r[3]) / 2 - middle[1], (r[0] + r[2]) / 2 - middle[0])
  strokes(0, 0.3, styles.wall, plan.walls.filter(isOuter).sort((a, b) => round(a) - round(b)).map(wall), 3)
  strokes(0.27, 0.5, styles.wall, plan.walls.filter((r) => !isOuter(r)).map(wall))

  const HALF_WALL = 0.11
  strokes(
    0.46,
    0.6,
    styles.line,
    [
      ...plan.windows.flatMap(([ax, az, bx, bz]) => [
        trace(corners([ax - HALF_WALL, az, bx + HALF_WALL, bz]), true),
        trace([[ax, az], [bx, bz]]),
      ]),
      ...plan.doors.map(([hx, hz, sx, sz, ox, oz]) => {
        const swing = Array.from({ length: 9 }, (_, i): Point => {
          const t = (i / 8) * (Math.PI / 2)
          return [
            hx + (sx - hx) * Math.cos(t) + (ox - hx) * Math.sin(t),
            hz + (sz - hz) * Math.cos(t) + (oz - hz) * Math.sin(t),
          ]
        })
        return trace([...swing, [hx, hz]])
      }),
    ],
    5
  )

  // Rooms that are not shown: hatched, as the model draws them.
  strokes(
    0.5,
    0.68,
    styles.hatch,
    plan.closed.map((r) => {
      const [ax, az, bx, bz] = r.map((v, i) => v + (i < 2 ? 0.09 : -0.09))
      let d = ''
      for (let s = Math.ceil((ax + az) / 0.34) * 0.34; s < bx + bz; s += 0.34) {
        const left = Math.max(ax, s - bz)
        const right = Math.min(bx, s - az)
        if (right - left > 0.05) d += trace([[left, s - left], [right, s - right]])
      }
      return d
    }),
    1.5
  )

  strokes(
    0.6,
    0.93,
    styles.thing,
    (plan.furniture ?? []).map((flat) =>
      trace(
        flat.flatMap((x, i): Point[] => (i % 2 ? [] : [[x, flat[i + 1]]])),
        flat.length > 6
      )
    ),
    6
  )

  const TICK = 0.09
  strokes(
    0.9,
    1,
    styles.line,
    (plan.dimensions ?? []).map(({ line: [ax, az, bx, bz] }) =>
      [[ax, az], [bx, bz]]
        .map(([x, z]) => trace([[x - TICK, z + TICK], [x + TICK, z - TICK]]))
        .concat(trace([[ax, az], [bx, bz]]))
        .join('')
    )
  )
  for (const { line: [ax, az, bx, bz], label } of plan.dimensions ?? []) {
    out.push(
      `<text class="${styles.figure}" transform="translate(${at([(ax + bx) / 2, (az + bz) / 2])})" ` +
        `${ax === bx ? 'dx="-10" dy="4" text-anchor="end"' : 'dy="-8" text-anchor="middle"'}>${label}</text>`
    )
  }

  // For a page without the script, which sets this for the real screen.
  const north = `<style>[data-sheet]{--sheet-heading:${-headingOf(overview.wide, chapter)}deg}</style>`
  return `${north}<svg viewBox="0 0 ${REFERENCE.width} ${REFERENCE.height}">${out.join('')}</svg>`
}

/** Which way the overview looks, as SheetHeading measures it: clockwise from north, -z. */
function headingOf(angle: OverviewAngle, chapter: Chapter) {
  const [x, , z] = axesFor(angle).ahead
  return +(((Math.atan2(x, -z) - chapter.transform.rotation[1]) * 180) / Math.PI).toFixed(1)
}

/** What the script in the page has to know. */
export function earlyData(chapter: Chapter): EarlyData | null {
  const { baked, model } = chapter
  if (!baked?.overview || !model) return null
  const { overview, lamps, light } = baked

  const pair = ({ url, size }: RoomFile): [string, number] => [url, size]
  const room = (path: string) => pair(packedFile(path) ?? roomFile(path))
  const view = (angle: OverviewAngle): EarlyView => ({
    fov: angle.fov,
    axes: axesFor(angle),
    points: overviewPoints(overview, angle),
    heading: headingOf(angle, chapter),
  })
  const angles = anglesOf(overview)
  const groups = ['day', 'dusk', 'night', ...Object.keys(lamps)]
  return {
    id: chapter.id,
    others: Object.fromEntries(
      chapters.filter((c) => c.id !== chapter.id).map((c) => [c.id, c.model ? room(c.model) : null])
    ),
    headings: Object.fromEntries(
      chapters.map((c) => {
        const angles = c.baked?.overview && anglesOf(c.baked.overview)
        return [
          c.id,
          angles
            ? {
                wide: headingOf(angles.wide, c),
                tall: headingOf(angles.tall, c),
                short: angles.short && headingOf(angles.short, c),
              }
            : null,
        ]
      })
    ),
    baked: chapters.filter((c) => c.baked).map((c) => c.id),
    model: room(model),
    light: pair(roomFile(`${light}light.json`)),
    maps: Object.fromEntries(
      groups.map((id) => {
        const both = (avif: boolean): [[string, number], [string, number]] => [
          pair(lightFile(light, id, false, avif)),
          pair(lightFile(light, id, true, avif)),
        ]
        return [id, { avif: both(true), other: both(false) }]
      })
    ),
    lamps: Object.entries(lamps).map(([id, lamp]) => [id, Boolean(lamp.evening)]),
    wide: view(angles.wide),
    tall: view(angles.tall),
    short: angles.short && view(angles.short),
    undo: inverse(matrixFor(overview)),
    paper: PAPER.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))) as EarlyData['paper'],
  }
}
