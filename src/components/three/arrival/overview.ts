/**
 * Where the overview camera stands, as plain arithmetic.
 *
 * Two things need this: RoomScene, to place the real camera, and the floor
 * plan that is on the page before three.js has arrived, whose lines must lie
 * exactly where that camera will show the walls. So there is one version, with
 * no three in it.
 *
 * `fovForAspect`, `pickAngle`, `fitCamera` and `floorToScreen` are also copied into the page
 * as text (see StageSheet.tsx) and have to stay self-contained: no imports, no
 * constants from outside the function.
 */
import type { Chapter, OverviewAngle } from '@/data/chapters'

export type Vec = [number, number, number]
/** A camera's directions in the room: to its right, up, and ahead. */
export type Axes = { right: Vec; up: Vec; ahead: Vec }
/** Space around the subject that something else covers, in CSS pixels. */
export type Insets = { top: number; right: number; bottom: number; left: number }
/** Camera position along its own axes, and the slope of its view. */
export type Fit = { across: number; along: number; depth: number; tan: number }

/** The cut walls, in metres: what has to fit above the floor in the overview. */
const CUT_HEIGHT = 1.4

/**
 * Vertical field of view is the wrong thing to hold constant.
 *
 * three's `fov` is vertical, so on a tall phone a shot authored for a wide
 * viewport keeps its vertical extent and loses width — you end up looking at
 * carpet with the furniture cropped off either side. Holding the *horizontal*
 * field instead preserves the composition the room was actually framed with.
 *
 * Clamped, because a strict horizontal lock on a tall viewport solves to well
 * over 100 degrees, which is both a fisheye and — with these dollhouse rooms —
 * mostly empty background above the half-height walls. Past the clamp the shot
 * is allowed to crop rather than distort.
 */
export function fovForAspect(authoredFov: number, aspect: number): number {
  // Blender renders 16:9 by default and the shots were judged against that.
  const authoredAspect = 16 / 9
  const widest = 62
  if (!aspect || !isFinite(aspect)) return authoredFov
  const halfWidth = Math.tan((authoredFov * Math.PI) / 360) * authoredAspect
  const adapted = (Math.atan(halfWidth / aspect) * 360) / Math.PI
  // Never *narrower* than authored: on wide screens the shot stays as framed.
  return Math.min(Math.max(adapted, authoredFov), widest)
}

export function axesFor({ turn, tilt }: OverviewAngle): Axes {
  const t = (turn * Math.PI) / 180
  const a = (tilt * Math.PI) / 180
  return {
    right: [Math.cos(t), 0, Math.sin(t)],
    up: [Math.sin(t) * Math.sin(a), Math.cos(a), -Math.cos(t) * Math.sin(a)],
    ahead: [Math.sin(t) * Math.cos(a), -Math.sin(a), -Math.cos(t) * Math.cos(a)],
  }
}

/** What has to be in frame, in metres of the room. */
export function overviewPoints(overview: Overview, angle: OverviewAngle): Vec[] {
  const points: Vec[] = []
  for (const [x0, z0, x1, z1] of angle.areas ?? overview.areas) {
    for (const y of [0, CUT_HEIGHT]) points.push([x0, y, z0], [x1, y, z0], [x0, y, z1], [x1, y, z1])
  }
  // The labels stand on tall things at the back; leave them room as well.
  return points.concat(overview.reach ?? [])
}

/**
 * The authored angles, and one more for an upright screen with little height to
 * spare: square on, so that the long side of the floor fills the width. Rooms
 * framed around their furniture instead of a floor area keep to `tall`.
 */
export function anglesOf({ wide, tall, areas }: Overview) {
  return { wide, tall, short: areas.length ? { ...tall, turn: 0, tilt: 42 } : undefined }
}

/**
 * Which of the angles suits a stage. An upright one is seen from
 * `tall`, unless so much of its height is covered (a phone with the browser's
 * own bars on it) that what is left lies on its side: then from `short`.
 *
 * Copied into the page as text as well, see above.
 */
export function pickAngle<T>(
  angles: { wide: T; tall: T; short?: T },
  width: number,
  height: number,
  insets: Insets
): T {
  if (width >= height * 1.2) return angles.wide
  const across = width - insets.left - insets.right
  const down = height - insets.top - insets.bottom
  return (across > down * 1.5 && angles.short) || angles.tall
}

/** Pixels the page chrome covers: the bar on top, the panel at the side or foot. */
export function overviewInsets(width: number, sheet = { left: 0, bottom: 0 }): Insets {
  return width < 640
    ? { top: 52 + (sheet.bottom ? 8 : 56), right: 10, bottom: Math.max(52, sheet.bottom), left: 10 }
    : { top: 62, right: 40, bottom: 20, left: Math.max(40, sheet.left) }
}

/**
 * Place a camera with fixed axes so that all points are in frame and fill it.
 * The direction is the composition; the distance and the centring follow from
 * the frame, including the strip of it that sits behind the top bar.
 */
export function fitCamera(
  axes: Axes,
  points: Vec[],
  fov: number,
  width: number,
  height: number,
  insets: Insets
): Fit {
  const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  // Slopes of the four sides of the usable frame, measured from its axis.
  const tan = Math.tan((fov * Math.PI) / 360)
  const slopeY = (inset: number) => tan * (1 - (2 * inset) / height)
  const slopeX = (inset: number) => (tan * (width - 2 * inset)) / height

  // Along one screen axis, a camera at (across, depth) sees a point when it is
  // on the inner side of both frame edges; that is two linear limits, and the
  // tightest of each decide how far back the camera has to be.
  const solve = (axis: Vec, plus: number, minus: number) => {
    let high = Infinity
    let low = Infinity
    for (let i = 0; i < points.length; i++) {
      const across = dot(points[i], axis)
      const depth = dot(points[i], axes.ahead)
      high = Math.min(high, plus * depth - across)
      low = Math.min(low, minus * depth + across)
    }
    return {
      depth: (high + low) / (plus + minus),
      at: (depth: number) => (plus * depth - high + (low - minus * depth)) / 2,
    }
  }
  const h = solve(axes.right, slopeX(insets.right), slopeX(insets.left))
  const v = solve(axes.up, slopeY(insets.top), slopeY(insets.bottom))
  const depth = Math.min(h.depth, v.depth)
  return { across: h.at(depth), along: v.at(depth), depth, tan }
}

/**
 * The floor is a plane, so what the camera does to it is a 3x3 matrix: from
 * (x, z, 1) in metres to pixels, by rows, before the division.
 */
export function floorToScreen(axes: Axes, fit: Fit, width: number, height: number): number[] {
  const k = height / 2 / fit.tan
  const { right, up, ahead } = axes
  const w = [ahead[0], ahead[2], -fit.depth]
  const row = (axis: Vec, at: number, middle: number, sign: number) =>
    [axis[0], axis[2], -at].map((v, i) => sign * k * v + middle * w[i])
  return row(right, fit.across, width / 2, 1).concat(row(up, fit.along, height / 2, -1), w)
}

type Overview = NonNullable<NonNullable<Chapter['baked']>['overview']>
