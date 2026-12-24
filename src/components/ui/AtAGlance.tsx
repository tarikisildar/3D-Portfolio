'use client'

import type { CvEntry } from '@/data/cv'
import { email, professional } from '@/data/links'
import { useChapter } from '@/components/three/ChapterContext'
import { EraLink } from './ProjectLink'
import { entryId, places } from './career'
import { outward } from './outward'

/**
 * The sheet's title block, on the home page: what I do, how to reach me and
 * the CV, before anyone scrolls. Read from the CV data. From an earlier room
 * it also says what I was doing there.
 */
export function AtAGlance({ cvPdf }: { cvPdf: string | null }) {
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
      <Row label="Now">
        {work(0, 1).map((e) => (
          <Job key={e.org} entry={e} role />
        ))}
      </Row>
      <Row label="Contact">
        <ul className="flex flex-wrap gap-x-4">
          {professional.map((link) => (
            <li key={link.href}>
              <a href={link.href} className="u-link" {...outward(link.href)}>
                {link === email ? link.detail : link.label}
              </a>
            </li>
          ))}
        </ul>
      </Row>
      <Row label="CV">
        <ul className="flex flex-wrap gap-x-4">
          <li>
            <EraLink href="/cv" className="u-link">
              Read it here
            </EraLink>
          </li>
          {cvPdf && (
            <li>
              <a href={cvPdf} download className="u-link">
                Download PDF
              </a>
            </li>
          )}
        </ul>
      </Row>
      {past && (
        <Row label={chapter.city}>
          {work(here, here + 1).map((e) => (
            <Job key={e.org} entry={e} role />
          ))}
        </Row>
      )}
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
    </dl>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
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
