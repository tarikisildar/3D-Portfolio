/**
 * Where the sun is over Nuremberg, and what the clocks there say.
 *
 * Pure functions with no imports, so they can be checked against an almanac
 * from a plain Node script. The formulas are NOAA's solar calculator, good to
 * well under a minute at this latitude.
 */

export const NUREMBERG = { lat: 49.45, lng: 11.08 }
const TIME_ZONE = 'Europe/Berlin'

const RAD = Math.PI / 180
const DAY_MS = 86_400_000

/** Refraction plus the sun's own radius: "sunrise" is its top edge appearing. */
const HORIZON = -0.833

/** Declination in degrees, and how far the sundial runs from the clock in minutes. */
function solar(time: number) {
  const century = (time / DAY_MS + 2440587.5 - 2451545) / 36525
  const meanLongitude = (280.46646 + century * (36000.76983 + century * 0.0003032)) % 360
  const anomaly = 357.52911 + century * (35999.05029 - 0.0001537 * century)
  const eccentricity = 0.016708634 - century * 0.000042037
  const centre =
    Math.sin(anomaly * RAD) * (1.914602 - century * 0.004817) +
    Math.sin(2 * anomaly * RAD) * 0.019993 +
    Math.sin(3 * anomaly * RAD) * 0.000289
  const node = (125.04 - 1934.136 * century) * RAD
  const longitude = meanLongitude + centre - 0.00569 - 0.00478 * Math.sin(node)
  const obliquity = (23.4392911 - 0.0130042 * century + 0.00256 * Math.cos(node)) * RAD

  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude * RAD)) / RAD
  const y = Math.tan(obliquity / 2) ** 2
  const equation =
    (4 / RAD) *
    (y * Math.sin(2 * meanLongitude * RAD) -
      2 * eccentricity * Math.sin(anomaly * RAD) +
      4 * eccentricity * y * Math.sin(anomaly * RAD) * Math.cos(2 * meanLongitude * RAD) -
      0.5 * y * y * Math.sin(4 * meanLongitude * RAD) -
      1.25 * eccentricity * eccentricity * Math.sin(2 * anomaly * RAD))
  return { declination, equation }
}

/** Height of the sun's centre above the horizon, in degrees. */
export function sunElevation(date: Date, { lat, lng } = NUREMBERG): number {
  const time = date.getTime()
  const { declination, equation } = solar(time)
  const minutes = (((time % DAY_MS) + DAY_MS) % DAY_MS) / 60_000
  const hourAngle = ((minutes + equation + 4 * lng) / 4 - 180) * RAD
  return (
    Math.asin(
      Math.sin(lat * RAD) * Math.sin(declination * RAD) +
        Math.cos(lat * RAD) * Math.cos(declination * RAD) * Math.cos(hourAngle)
    ) / RAD
  )
}

/** Sunrise and sunset on the calendar day `date` falls on in Nuremberg. */
export function sunTimes(date: Date, { lat, lng } = NUREMBERG): { rise: Date; set: Date } {
  const { year, month, day } = berlinClock(date)
  const midnight = Date.UTC(year, month - 1, day)

  const crossing = (sign: 1 | -1) => {
    // The sun moves while we solve for it, so refine from noon twice.
    let time = midnight + DAY_MS / 2
    for (let i = 0; i < 3; i++) {
      const { declination, equation } = solar(time)
      const cos =
        (Math.sin(HORIZON * RAD) - Math.sin(lat * RAD) * Math.sin(declination * RAD)) /
        (Math.cos(lat * RAD) * Math.cos(declination * RAD))
      const hourAngle = Math.acos(Math.min(1, Math.max(-1, cos))) / RAD
      time = midnight + (720 - 4 * (lng - sign * hourAngle) - equation) * 60_000
    }
    return new Date(time)
  }

  return { rise: crossing(-1), set: crossing(1) }
}

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
})

/** What a wall clock in Nuremberg shows, whatever zone the visitor is in. */
export function berlinClock(date: Date) {
  const part: Record<string, number> = {}
  for (const { type, value } of clock.formatToParts(date)) part[type] = Number(value)
  return {
    year: part.year,
    month: part.month,
    day: part.day,
    /** Minutes since midnight, with the seconds as a fraction. */
    minutes: part.hour * 60 + part.minute + part.second / 60,
  }
}

/** The moment, on `date`'s day in Nuremberg, when the clock shows `minutes`. */
export function atBerlinMinutes(date: Date, minutes: number): Date {
  const { year, month, day } = berlinClock(date)
  const guess = Date.UTC(year, month - 1, day) + minutes * 60_000
  // The zone's offset, read back from the clock itself so summer time needs
  // no rules here. Twice, because the first guess can sit across a change.
  let time = guess
  for (let i = 0; i < 2; i++) {
    const shown = berlinClock(new Date(time))
    const wall = Date.UTC(shown.year, shown.month - 1, shown.day) + shown.minutes * 60_000
    time += guess - wall
  }
  return new Date(time)
}

export function formatMinutes(minutes: number): string {
  const whole = ((Math.floor(minutes) % 1440) + 1440) % 1440
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}
