'use client'

import { useChapter } from '@/components/three/ChapterContext'
import type { Chapter } from '@/data/chapters'
import { cv, type CvEntry } from '@/data/cv'
import { email, professional } from '@/data/links'
import { CareerPlan } from '@/components/ui/CareerPlan'
import { PageHead } from '@/components/ui/PageHead'
import { SmartLink } from '@/components/ui/SmartLink'
import { duration, entryId, formatMonth, places } from '@/components/ui/career'
import { outward } from '@/components/ui/outward'
import { trackButtonClick } from '@/utils/analytics'

/**
 * The CV: the whole of it to scale first, then one sheet per city, newest
 * first.
 *
 * Shared across chapters, so it reads the same from any year. What the chapter
 * changes is which city is marked as "here", and each city's heading is a way
 * to travel there: the page scrolls up to the stage and the map flies you over.
 *
 * It prints as a plain two-column CV on A4 (see "Printed CV" in globals.css).
 */

const pad = (n: number) => String(n).padStart(2, '0')

export function CvSheet({ now, pdf, hash }: { now: string; pdf: string | null; hash: string }) {
  const { chapter, pending, goTo } = useChapter()
  const here = pending?.id ?? chapter.id

  const travel = (id: string) => {
    // The trip plays on the stage, which the page has scrolled over.
    window.scrollTo({ top: 0, behavior: 'smooth' })
    goTo(id)
  }

  const print = () => {
    trackButtonClick('print_cv', 'cv_page')
    window.print()
  }

  return (
    <div className="cv" data-cv-hash={hash}>
      <PageHead title="CV" lede={cv.intro}>
        <div className="print:hidden">
          <dl className="tb">
            <div>
              <dt>Name</dt>
              <dd>Tarik Isildar</dd>
            </div>
            <div>
              <dt>Place</dt>
              <dd>{places[0].chapter.city}</dd>
            </div>
            <div>
              <dt>Contact</dt>
              <dd className="flex flex-wrap gap-x-4">
                {professional.map((link) => (
                  <SmartLink key={link.href} href={link.href}>
                    {link === email ? link.detail : link.label}
                  </SmartLink>
                ))}
              </dd>
            </div>
            <div>
              <dt>Paper</dt>
              <dd className="flex flex-wrap gap-x-4">
                {pdf && (
                  <a
                    href={pdf}
                    download
                    onClick={() => trackButtonClick('download_cv', 'cv_page')}
                    className="u-link"
                  >
                    Download PDF
                  </a>
                )}
                <button type="button" onClick={print} className="u-link">
                  Print
                </button>
              </dd>
            </div>
          </dl>
        </div>
      </PageHead>

      {/* On paper, links are useless as words: name and addresses instead. */}
      <div className="cv-print-head hidden print:block">
        <p className="cv-print-head__name">Tarik Isildar</p>
        <p>
          {places[0].entries[0].role}, {places[0].chapter.city}
        </p>
        <p className="cv-print-head__contact">
          {professional.map((link) => (
            <a key={link.href} href={link.href}>
              {link.href.replace(/^mailto:|^https?:\/\//, '')}
            </a>
          ))}
        </p>
        <p className="cv-print-head__intro">{cv.intro}</p>
      </div>

      <section aria-labelledby="cv-plan" className="cv-plan mx-auto max-w-6xl px-6 pb-14 pt-10 sm:pb-20 sm:pt-12">
        <h2 id="cv-plan" className="u-title mb-6 print:hidden">
          Timeline, to scale
        </h2>
        <CareerPlan now={now} />
      </section>

      <ol className="mx-auto max-w-6xl px-6">
        {places.map((place, i) => {
          const c = place.chapter
          const current = c.id === here
          const [from, to] = c.period
          const earlier = places[i + 1]?.chapter

          return (
            <li key={c.id}>
              <section
                id={`cv-${c.id}`}
                aria-labelledby={`cv-${c.id}-city`}
                className="cv-place grid gap-x-12 gap-y-8 border-t border-[var(--ink)] py-10 sm:py-12 md:grid-cols-[17rem_minmax(0,1fr)]"
              >
                {/* The city is the heading and the button. Sticky, so the
                    place stays named while its entries scroll past. */}
                <div className="md:sticky md:top-[calc(var(--bar-h)+1.5rem)] md:self-start">
                  <p className="cv-place__name hidden print:block">{c.city}</p>
                  <h2 className="print:hidden">
                    <button
                      type="button"
                      onClick={() => travel(c.id)}
                      disabled={pending !== null}
                      aria-current={current ? 'location' : undefined}
                      className="cv-city group w-full text-left disabled:cursor-wait"
                    >
                      <span className="cv-city__sheet u-figures">Sheet {pad(place.sheet)}</span>
                      <span id={`cv-${c.id}-city`} className="cv-city__name">
                        {c.city}
                      </span>
                      <span className="cv-city__years u-figures">
                        {from}&ndash;{to ?? 'now'}
                      </span>
                      <span className="cv-city__action">
                        {current ? (
                          <>
                            <span aria-hidden className="cv-city__dot" />
                            You are here
                          </>
                        ) : (
                          c.model ? 'See the room I lived in' : `Go to ${c.city}`
                        )}
                      </span>
                    </button>
                  </h2>
                  {place.note && (
                    <p className="mt-4 text-[0.9375rem] leading-relaxed text-[var(--ink-soft)]">{place.note}</p>
                  )}
                </div>

                <ol className="cv-entries divide-y divide-[var(--rule-soft)]">
                  {place.entries.map((entry) => (
                    <Entry key={entryId(entry)} entry={entry} now={now} />
                  ))}
                </ol>
              </section>
              {earlier && <Journey from={earlier} to={c} />}
            </li>
          )
        })}
      </ol>

      <section aria-labelledby="cv-tools" className="mx-auto max-w-6xl px-6 pb-16">
        <div className="cv-place grid gap-x-12 gap-y-6 border-t border-[var(--ink)] pt-10 md:grid-cols-[17rem_minmax(0,1fr)]">
          <h2 id="cv-tools" className="cv-place__name u-title">
            Tools
          </h2>
          <dl className="cv-tools">
            {cv.skills.map((group) => (
              <div
                key={group.label}
                className="grid gap-x-6 gap-y-1 border-b border-[var(--rule-soft)] py-3.5 first:pt-0 last:border-0 sm:grid-cols-[8.5rem_1fr]"
              >
                <dt className="text-[0.9375rem] text-[var(--ink-soft)]">{group.label}</dt>
                <dd className="text-[1.0625rem] leading-normal">{group.items.join(', ')}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  )
}

/**
 * The move that led here, in the same terms the map uses for it: a train
 * within a country, a flight across a border. The list runs newest first, so
 * reading down is reading back, but the journey went the other way.
 */
function Journey({ from, to }: { from: Chapter; to: Chapter }) {
  let mode = from.country === to.country ? 'Train' : 'Flight'
  if (from.city === 'Munich' && to.city === 'Nuremberg') mode = 'RE1'

  return (
    <p className="u-figures flex items-center gap-4 pb-6 text-[0.875rem] text-[var(--ink-soft)] print:hidden">
      <span aria-hidden className="h-px flex-1 border-t border-dashed border-[var(--rule)]" />
      {mode} from {from.city} to {to.city}, {to.period[0]}
      <span aria-hidden className="h-px flex-1 border-t border-dashed border-[var(--rule)]" />
    </p>
  )
}

function Entry({ entry, now }: { entry: CvEntry; now: string }) {
  const time = duration(entry, now)
  return (
    <li id={entryId(entry)} className="cv-entry grid gap-x-6 gap-y-2 py-8 first:pt-0 last:pb-0 sm:grid-cols-[8.5rem_1fr]">
      <p className="u-figures text-[0.875rem] leading-relaxed text-[var(--ink-soft)] sm:pt-[0.3rem]">
        <span className="whitespace-nowrap">
          {formatMonth(entry.from)} &ndash; {entry.to ? formatMonth(entry.to) : 'now'}
        </span>
        {time && <span className="cv-entry__time max-sm:ml-3 sm:block">{time}</span>}
      </p>

      <div>
        <h3 className="text-[1.375rem] leading-tight">
          <span className="u-name">
            {entry.orgUrl ? (
              <a href={entry.orgUrl} {...outward(entry.orgUrl)} className="u-link">
                {entry.org}
              </a>
            ) : (
              entry.org
            )}
          </span>
          {entry.role && <span className="cv-entry__role mt-1 block text-[1.0625rem]">{entry.role}</span>}
        </h3>
        {entry.location && <p className="mt-1 text-[0.875rem] text-[var(--ink-soft)]">{entry.location}</p>}

        {entry.summary && <p className="u-lede mt-3 text-[1rem]">{entry.summary}</p>}

        {entry.highlights && entry.highlights.length > 0 && (
          <ul className="mt-3 space-y-2 text-[1rem] leading-normal">
            {entry.highlights.map((h) => (
              <li key={h} className="relative max-w-[62ch] pl-6">
                <span aria-hidden className="absolute left-0 top-[0.75em] h-px w-3 bg-[var(--ink)]" />
                {h}
              </li>
            ))}
          </ul>
        )}

        {entry.tags && entry.tags.length > 0 && (
          <p className="mt-3 text-[0.875rem] text-[var(--ink-soft)]">{entry.tags.join(', ')}</p>
        )}

        {entry.links && entry.links.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[0.9375rem] print:hidden">
            {entry.links.map((link) => (
              <li key={link.href} className="py-1">
                <SmartLink href={link.href}>{link.label}</SmartLink>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  )
}
