'use client'

import type { CvEntry } from '@/data/cv'
import { professional } from '@/data/links'
import { useChapter } from '@/components/three/ChapterContext'
import { EraLink } from './ProjectLink'
import { entryId, places } from './career'

/**
 * The sheet's title block, on the home page: what I do and where, before
 * anyone scrolls. Read from the CV. From an earlier room it says what I was
 * doing there, and what I do now.
 */
export function AtAGlance() {
  const { chapter } = useChapter()
  const here = places.findIndex((p) => p.chapter.id === chapter.id)
  if (here < 0) return null

  const work = (from: number, to?: number) =>
    places.slice(from, to).flatMap((p) => p.entries.filter((e) => e.kind === 'work'))
  const studies = places.slice(here).flatMap((p) => p.entries.filter((e) => e.kind === 'study'))
  const past = here > 0
  const before = work(here + 1)

  return (
    <dl className="tb">
      {past && <Row label="Now">{work(0, 1).map((e) => <Job key={e.org} entry={e} role />)}</Row>}
      <Row label={past ? `${chapter.period[0]}–${chapter.period[1]?.slice(2)}` : 'Now'}>
        {work(here, here + 1).map((e) => (
          <Job key={e.org} entry={e} role />
        ))}
      </Row>
      {before.length > 0 && (
        <Row label="Before">
          {before.map((e, i) => (
            <span key={e.org}>
              {i > 0 && ', '}
              <Job entry={e} />
            </span>
          ))}
        </Row>
      )}
      {studies.length > 0 && (
        <Row label="Studied">
          <EraLink href={`/cv#${entryId(studies[0])}`} className="u-link">
            {studies[0].role}
          </EraLink>
          , {studies[0].org}
        </Row>
      )}
      <Row label="Contact">
        <ul className="flex flex-wrap gap-x-4">
          {professional.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                className="u-link"
                {...(link.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </Row>
    </dl>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="u-figures">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Job({ entry, role = false }: { entry: CvEntry; role?: boolean }) {
  const link = (
    <EraLink href={`/cv#${entryId(entry)}`} className="u-link">
      {entry.org}
    </EraLink>
  )
  if (!role) return link
  return (
    <span className="block">
      {entry.role && `${entry.role}, `}
      {link}
    </span>
  )
}
