import Image from 'next/image'
import { Fragment, type CSSProperties } from 'react'
import { formatEntryDate, type RouteDay } from '@/utils/mdUtils'
import { EraLink } from './ProjectLink'

/**
 * A travel log as a dimension line: a tick for every day written about, the
 * place where it changes, and that day's photo above it. Each tick goes to its
 * entry.
 *
 * Days nobody wrote about are not drawn to length; the line is broken there,
 * the way a drawing shortens a long part. Up to a week every day has its photo
 * and date. A longer trip closes up to numbered ticks and scrolls sideways
 * where it does not fit. One day is not a route, so it draws nothing.
 *
 * `small` is the line alone, for the blog index.
 */
export function RouteSheet({ slug, route, small = false }: { slug: string; route: RouteDay[]; small?: boolean }) {
  if (route.length < 2) return null
  const size = small ? 'small' : route.length > 7 ? 'dense' : 'full'

  const columns: string[] = []
  route.forEach((d, i) => {
    if (i > 0 && d.day - route[i - 1].day > 1) columns.push('var(--gap)')
    // The line ends at the last tick, so the last day only takes what it needs.
    columns.push(i === route.length - 1 ? 'max-content' : 'minmax(max-content, 1fr)')
  })

  // A place is written once, where the trip gets there, and may run on under
  // the days spent in it.
  const arrivals: number[] = []
  let known: string | undefined
  route.forEach((d, i) => {
    if (d.place && d.place !== known) arrivals.push(i)
    known = d.place ?? known
  })
  const stay = (i: number) => (arrivals.find((a) => a > i) ?? route.length) - i

  return (
    <nav aria-label="Days of the trip" className="route" data-size={size}>
      <ol style={{ gridTemplateColumns: columns.join(' ') } as CSSProperties}>
        {route.map((d, i) => {
          const missing = i > 0 ? d.day - route[i - 1].day - 1 : 0
          return (
            <Fragment key={d.id}>
              {missing > 0 && <li aria-hidden className="route__break" />}
              <li className="route__day">
                <EraLink
                  href={`/blog/${slug}#${d.id}`}
                  title={size === 'full' ? undefined : [formatEntryDate(d.date), d.place].filter(Boolean).join(', ')}
                >
                  {size !== 'small' && d.photo && (
                    <span className="route__photo">
                      <Image src={d.photo.src} alt="" fill sizes={size === 'full' ? '9rem' : '4rem'} />
                    </span>
                  )}
                  <span className="route__label">
                    <span className="sr-only">Day </span>
                    {size === 'full' && <span aria-hidden>Day </span>}
                    {d.day}
                    <span className={size === 'full' ? 'route__date' : 'sr-only'}> {formatEntryDate(d.date)}</span>
                  </span>
                  {arrivals.includes(i) && (
                    <span className="route__place" data-stay={stay(i) > 1 || undefined} style={{ '--stay': stay(i) } as CSSProperties}>
                      {d.place}
                    </span>
                  )}
                </EraLink>
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
