/**
 * How much of each baked sky is in the room for a given height of the sun.
 * Pure, so the curves can be tested without a browser.
 */

export type NaturalWeights = { day: number; dusk: number; night: number }

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
export function smooth(from: number, to: number, x: number) {
  const t = clamp01((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/**
 * Dawn reuses dusk: same sky colours, and the difference in sun direction is
 * not something a visitor can check.
 *
 * Daylight outweighs the other maps many times over, so a straight crossfade
 * would look like full day until the last moment. Squaring its share spreads
 * the change over the whole descent of the sun.
 */
export function naturalWeights(elevation: number): NaturalWeights {
  const day = smooth(-2, 9, elevation)
  const night = 1 - smooth(-9, -1, elevation)
  return {
    day: day * day,
    dusk: smooth(-9, -2, elevation) * (1 - smooth(3, 10, elevation)),
    night,
  }
}

/** 0 in daylight, 1 once it is dark enough that people reach for a lamp. */
export function darkness(elevation: number) {
  return 1 - smooth(-6, 4, elevation)
}

/** 0 while the stage is drawn on day paper, 1 once it is the night sheet. */
export function nightfall(elevation: number) {
  return 1 - smooth(-7, 3, elevation)
}

export type TimePreset = 'day' | 'dusk' | 'night'
export type Phase = 'Day' | 'Dawn' | 'Dusk' | 'Night'

export function phaseName(elevation: number, minutes: number): Phase {
  if (elevation > 6) return 'Day'
  if (elevation < -7) return 'Night'
  return minutes < 720 ? 'Dawn' : 'Dusk'
}
