import { useEffect, useRef, type CSSProperties } from 'react'
import { duration, entryId, isYearOnly, monthIndex, places } from './career'

/** Height of the bar along the bottom (--rail-h): what is behind it is not on screen yet. */
const RAIL = 56

/**
 * The CV on one line of sight: every job and degree as a dimension line, drawn
 * to scale against the years. It shows what a list of dates makes you work
 * out: how long each lasted, and that the jobs ran alongside the degrees.
 *
 * Each line links to its entry further down. The lines are plotted once, when
 * the plan first scrolls into view. Until then they are simply there, at their
 * full length, so nothing depends on it.
 */
export function CareerPlan({ now }: { now: string }) {
  const entries = places.flatMap((p) => p.entries)
  const today = monthIndex(now, 'to') + 1
  const start = Math.floor(Math.min(...entries.map((e) => monthIndex(e.from, 'from'))) / 12) * 12
  const years = Math.ceil((today - start) / 12)
  const plan = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = plan.current
    const first = el?.querySelector('.plan__dim')
    // Already on screen: someone may be reading it.
    if (!el || !first || first.getBoundingClientRect().top < window.innerHeight - RAIL) return
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      el.dataset.plot = ''
      watch.disconnect()
    }, { rootMargin: `0px 0px -${RAIL}px 0px` })
    watch.observe(first)
    return () => watch.disconnect()
  }, [])

  const at = (month: number) => `${(((month - start) / (years * 12)) * 100).toFixed(3)}%`

  return (
    <div ref={plan} className="plan" style={{ '--years': years } as CSSProperties}>
      <div aria-hidden className="grid md:grid-cols-[17rem_minmax(0,1fr)] md:gap-12">
        <div className="plan__axis u-figures md:col-start-2">
          {Array.from({ length: years }, (_, i) => (
            <span key={i} style={{ '--a': at(start + i * 12) } as CSSProperties}>
              {start / 12 + i}
            </span>
          ))}
          <span className="plan__now">now</span>
        </div>
      </div>

      <ol>
        {places.map((place) => (
          <li
            key={place.chapter.id}
            className="grid border-t border-[var(--rule)] last:border-b md:grid-cols-[17rem_minmax(0,1fr)] md:gap-12"
          >
            <p className="u-name pt-3 text-[1.0625rem] md:pt-4">{place.chapter.city}</p>
            <ol className="plan__lane">
              {place.entries.map((entry) => {
                const from = monthIndex(entry.from, 'from')
                const to = entry.to ? monthIndex(entry.to, 'to') + 1 : today
                const vague = isYearOnly(entry.from)
                const time = duration(entry, now)
                return (
                  <li key={entryId(entry)}>
                    <a
                      href={`#${entryId(entry)}`}
                      className="plan__row"
                      data-kind={entry.kind}
                      data-open={entry.to ? undefined : ''}
                      data-late={(from - start) / (years * 12) > 0.6 ? '' : undefined}
                      data-mid={(from - start) / (years * 12) > 0.4 ? '' : undefined}
                      data-vague={vague ? '' : undefined}
                      style={
                        {
                          '--a': at(from),
                          '--b': at(to),
                          '--v': vague ? `${Math.min(100, (12 / (to - from)) * 100)}%` : undefined,
                        } as CSSProperties
                      }
                    >
                      <span className="plan__label">
                        {entry.kind === 'study' ? entry.role : entry.org}
                        <span className="plan__time u-figures">{time ?? `since ${entry.from}`}</span>
                      </span>
                      <span aria-hidden className="plan__dim" />
                    </a>
                  </li>
                )
              })}
              <li aria-hidden className="plan__today" style={{ '--b': at(today) } as CSSProperties} />
            </ol>
          </li>
        ))}
      </ol>
    </div>
  )
}
