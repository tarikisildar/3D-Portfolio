'use client'

import { useChapter } from './ChapterContext'
import type { PageType } from './shots'
import { useTour } from './apartment/tour'
import styles from './DrawingSheet.module.css'

/**
 * The stage drawn as a sheet from an architect's set.
 *
 * The rooms are models of real flats, and the chrome around them borrows from
 * the drawings those flats would have been built from: crop marks at the
 * corners, a title block naming the sheet, and a north point. It turns the
 * hard bottom edge of the viewport into the edge of a sheet rather than the
 * edge of a widget.
 *
 * The north point is live. It turns as the camera does (see SheetHeading), so
 * it keeps pointing at the room's north while the view swings between shots.
 */

export const VIEW_NAMES: Record<PageType, string> = {
  home: 'Overview',
  about: 'About',
  projects: 'Projects',
  cv: 'CV',
  blog: 'Blog',
  notFound: 'Nowhere',
  procrastinate: 'Screen',
}

/** One object for good: a new one would make React clear the figure. */
const UNKNOWN = { __html: '' }

type Props = {
  view: PageType
  /** The room is not on the stage yet, or will not be, for the reason in `note`. */
  drawing: boolean
  note: string
}

export function DrawingSheet({ view, drawing, note }: Props) {
  const { chapter, all } = useChapter()
  const { stops, stop, inside } = useTour()
  const visiting = inside && view !== 'procrastinate'
  const place = visiting ? (stops.find(({ id }) => id === stop)?.label ?? 'On foot') : undefined
  const [from, to] = chapter.period
  const sheet = all.findIndex((c) => c.id === chapter.id) + 1
  const pad = (n: number) => String(n).padStart(2, '0')

  return (
    // z-[5]: over the room and its object markers (z 1–4), under the stage
    // controls (z 10) and the map transition (z 20).
    <div aria-hidden className="sheet pointer-events-none absolute inset-0 z-[5]">
      <span className="sheet__crop sheet__crop--tl" />
      <span className="sheet__crop sheet__crop--tr" />
      <span className="sheet__crop sheet__crop--bl" />
      <span className="sheet__crop sheet__crop--br" />
      {/* The night drawing is dark and the page is not: a ruler laid along the
          foot of the sheet takes one into the other. */}
      {chapter.baked && <span className={styles.ruler} />}

      <div className="sheet__north">
        <svg viewBox="0 0 40 40" width="40" height="40">
          {/* On paper of its own: a wall can be as dark as the ink. */}
          <circle cx="20" cy="20" r="15" fill="var(--veil-strong)" stroke="currentColor" strokeWidth="1" />
          <g className="sheet__needle">
            <path d="M20 7 L25 24 L20 21 L15 24 Z" fill="currentColor" />
            <text
              x="20"
              y="4.5"
              textAnchor="middle"
              fontSize="6.5"
              fill="currentColor"
              stroke="var(--plaster)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              N
            </text>
          </g>
        </svg>
      </div>

      <dl className="sheet__block" data-visiting={place ? '' : undefined}>
        <div className={`sheet__cell sheet__cell--sheet ${styles.number}`}>
          <dt>Sheet</dt>
          <dd className="u-figures">
            {pad(sheet)}
            <span className="sheet__of">/{pad(all.length)}</span>
          </dd>
        </div>
        <div className="sheet__cell sheet__cell--place">
          <dt>Place</dt>
          <dd className="sheet__place">{chapter.city}</dd>
        </div>
        <div className="sheet__cell sheet__cell--wide">
          <dt>Years</dt>
          <dd className="u-figures">
            {from}&ndash;{to ?? 'now'}
          </dd>
        </div>
        <div className="sheet__cell sheet__cell--wide sheet__cell--view">
          <dt>View</dt>
          <dd>{place ?? (view === 'home' && chapter.baked?.overview?.passing ? 'Living room' : VIEW_NAMES[view])}</dd>
        </div>
        {drawing && (
          <div className={`sheet__cell ${styles.progress}`}>
            <dt>{note ? 'Room' : 'Drawing'}</dt>
            {note ? (
              <dd>{note}</dd>
            ) : (
              // Written by the script in the page as the downloads come in.
              <dd
                data-percent=""
                className="u-figures"
                suppressHydrationWarning
                dangerouslySetInnerHTML={UNKNOWN}
              />
            )}
          </div>
        )}
      </dl>
    </div>
  )
}
