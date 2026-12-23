import { cv, type CvEntry } from '@/data/cv'
import { chapters } from '@/data/chapters'

/**
 * Facts read out of the CV data, so the home page, the projects and the CV
 * all say the same thing without anyone writing it down twice.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 'YYYY-MM' -> 'Apr 2024'; 'YYYY' stays as it is. */
export function formatMonth(value: string) {
  const [year, month] = value.split('-')
  return month ? `${MONTHS[Number(month) - 1]} ${year}` : year
}

/** Months since year 0. A bare year counts from its January, or to its December. */
export function monthIndex(value: string, edge: 'from' | 'to') {
  const [year, month] = value.split('-').map(Number)
  return year * 12 + (month ? month - 1 : edge === 'from' ? 0 : 11)
}

export const isYearOnly = (value: string) => !value.includes('-')

/**
 * '2 yr 7 mo', counting both end months. Null when either end is known only
 * to the year: that is not enough to state a length.
 */
export function duration(entry: CvEntry, now: string) {
  const to = entry.to ?? now
  if (isYearOnly(entry.from) || isYearOnly(to)) return null
  const months = monthIndex(to, 'to') - monthIndex(entry.from, 'from') + 1
  const [y, m] = [Math.floor(months / 12), months % 12]
  return [y && `${y} yr`, m && `${m} mo`].filter(Boolean).join(' ')
}

/** Anchor for an entry on the CV page. */
export const entryId = (entry: CvEntry) =>
  `cv-${entry.org.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

/** Latest first: by when it ended, then by when it began. */
const recentFirst = (a: CvEntry, b: CvEntry) =>
  monthIndex(b.to ?? '9999-12', 'to') - monthIndex(a.to ?? '9999-12', 'to') ||
  monthIndex(b.from, 'from') - monthIndex(a.from, 'from')

/** The CV by city, newest city and newest entry first. */
export const places = cv.places
  .flatMap((place) => {
    const index = chapters.findIndex((c) => c.id === place.chapter)
    if (index < 0) return []
    return [{ ...place, chapter: chapters[index], sheet: index + 1, entries: [...place.entries].sort(recentFirst) }]
  })
  .sort((a, b) => b.sheet - a.sheet)

export type Place = (typeof places)[number]

/** The project a CV link points at, if it points at one. */
export const projectSlugFrom = (href: string) =>
  href.match(/^\/projects(?:\/|\?project=)([^&#/?]+)/)?.[1] ?? null

/** Where a project was made: the CV entry that links to it. */
export function madeAt(slug: string): CvEntry | undefined {
  return places
    .flatMap((p) => p.entries)
    .find((e) => e.links?.some((l) => projectSlugFrom(l.href) === slug))
}
