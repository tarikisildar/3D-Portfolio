'use client'

import { useChapter } from '@/components/three/ChapterContext'
import { PageHead } from './PageHead'
import { EraLink } from './ProjectLink'

/**
 * Shown when a section exists as a route but this chapter has no content for it.
 *
 * Chapters declare their own sections, so an early chapter might have no CV and
 * a short one no blog. The nav hides those links, but a deep link or the Back
 * button can still land here — better to explain and offer a way across than to
 * render an empty page.
 */
export function ChapterMissing({ section }: { section: string }) {
  const { chapter, all, pending, goTo } = useChapter()
  const [from, to] = chapter.period

  const elsewhere = all.filter((c) => c.id !== chapter.id)

  const travel = (id: string) => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    goTo(id)
  }

  return (
    <section>
      <PageHead
        title="Not written yet"
        lede={
          <p>
            {section} isn&apos;t part of the {chapter.city} chapter ({from}&ndash;{to ?? 'now'}) yet. It is in
            these:
          </p>
        }
      />
      <div className="mx-auto max-w-6xl px-6 pb-16">

        {/* The same city blocks the CV uses: a place you can travel to. */}
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {elsewhere.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => travel(c.id)}
                disabled={pending !== null}
                className="cv-city w-full text-left disabled:cursor-wait"
              >
                <span className="cv-city__name">{c.city}</span>
                <span className="cv-city__years u-figures">
                  {c.period[0]}&ndash;{c.period[1] ?? 'now'}
                </span>
                <span className="cv-city__action">
                  Go to {c.city}
                  <span aria-hidden className="cv-city__arrow">&rarr;</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <p className="mt-10 text-[0.9375rem]">
          <EraLink href="/" className="u-link py-1">
            Back home
          </EraLink>
        </p>
      </div>
    </section>
  )
}
