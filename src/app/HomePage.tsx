'use client'

import type { ReactNode } from 'react'
import Image from 'next/image'
import { useProcrastinate } from '@/components/three/ProcrastinateContext'
import { useChapter } from '@/components/three/ChapterContext'
import { AtAGlance } from '@/components/ui/AtAGlance'
import { FeaturedProject } from '@/components/ui/FeaturedProject'
import { PageHead } from '@/components/ui/PageHead'
import { EraLink, ProjectLink } from '@/components/ui/ProjectLink'
import { madeAt } from '@/components/ui/career'
import { formatYears, orderedProjects } from '@/components/ui/projectList'

const featured = orderedProjects.filter((p) => p.featured)
const others = orderedProjects.filter((p) => !p.featured).slice(0, 4)

export function HomePage({ cvPdf, latest }: { cvPdf: string | null; latest?: ReactNode }) {
  const { start: startProcrastinating } = useProcrastinate()
  // Landing copy is per chapter: the greeting, the description of *this* room,
  // and the About teaser all belong to the era you are standing in.
  const { chapter } = useChapter()
  const home = chapter.content.home

  const triggerProcrastinate = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    startProcrastinating('card_click', 'homepage')
  }

  const [lead, ...rest] = featured
  // Two fit beside the lead; any more get a row of their own.
  const beside = rest.slice(0, 2)
  const below = rest.slice(2)

  return (
    <>
      <PageHead
        title={home.greeting}
        lede={home.roomBlurb}
        note={
          chapter.model &&
          `Click the marked objects in the room, or use the bar along the bottom. The years up top take you somewhere ${chapter.period[1] ? 'else I lived' : 'I lived earlier'}.`
        }
      >
        <AtAGlance cvPdf={cvPdf} />
      </PageHead>

      <section className="mx-auto max-w-6xl px-6 py-14 sm:py-20">
        <h2 className="u-title">Selected work</h2>
        <div className="mt-8 grid gap-x-12 gap-y-12 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          {lead && <FeaturedProject project={lead} layout="lead" />}
          <div className="grid content-start gap-y-12">
            {beside.map((project) => (
              <FeaturedProject key={project.id} project={project} />
            ))}
          </div>
          {below.map((project) => (
            <FeaturedProject key={project.id} project={project} layout="row" />
          ))}
        </div>

        <ul className="mt-14 border-t border-[var(--ink)]">
          {others.map((project) => (
            <li key={project.id} className="border-b border-[var(--rule-soft)]">
              <ProjectLink
                slug={project.slug}
                className="row-link grid gap-x-12 gap-y-1 py-4 md:grid-cols-[minmax(0,1fr)_17rem_6rem] md:items-baseline"
              >
                <span className="row-link__title u-name text-[1.125rem]">{project.title}</span>
                <span className="text-[0.875rem] text-[var(--ink-soft)] max-md:hidden">
                  {madeAt(project.slug)?.org}
                </span>
                <span className="u-figures text-[0.875rem] text-[var(--ink-soft)] md:text-right">
                  <span className="md:hidden">{madeAt(project.slug) && `${madeAt(project.slug)?.org}, `}</span>
                  {formatYears(project)}
                </span>
              </ProjectLink>
            </li>
          ))}
        </ul>
        <p className="mt-6">
          <EraLink href="/projects" className="u-link inline-block py-1">
            All {orderedProjects.length} projects
          </EraLink>
        </p>
      </section>

      {latest && (
        <section className="mx-auto max-w-6xl px-6 pb-14 sm:pb-20">
          <h2 className="u-title border-b border-[var(--ink)] pb-5">Latest from the blog</h2>
          {latest}
          <p className="border-t border-[var(--rule-soft)] pt-6">
            <EraLink href="/blog" className="u-link inline-block py-1">
              All posts
            </EraLink>
          </p>
        </section>
      )}

      <section className="border-t border-[var(--rule-soft)]">
        <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-6 py-14 sm:py-20 md:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="relative aspect-[4/5] overflow-hidden bg-[var(--plaster-deep)]">
            <Image
              src={home.photo}
              alt="Tarik Isildar"
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 17rem"
            />
          </div>
          <div>
            <h2 className="u-title">About me</h2>
            {home.aboutPreview.map((paragraph, i) => (
              <p
                key={i}
                className={`u-lede mt-5 ${i === 0 ? 'text-[clamp(1.125rem,2vw,1.375rem)]' : 'text-[1.0625rem]'}`}
              >
                {paragraph}
              </p>
            ))}
            {chapter.content.about && (
              <p className="mt-6">
                <EraLink href="/about" className="u-link inline-block py-1">
                  More about me
                </EraLink>
              </p>
            )}

            {/* The one joke on the page, as an aside. */}
            {Boolean(chapter.model && chapter.videos?.length) && (
              <p className="u-lede mt-10 border-t border-[var(--rule-soft)] pt-6 text-[1.0625rem] text-[var(--ink-soft)]">
                Feeling unproductive?{' '}
                <button type="button" onClick={triggerProcrastinate} className="u-link text-[var(--ink)]">
                  Put something on the screen
                </button>{' '}
                and see what I do instead of working. There is exactly one rickroll on this website.
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  )
}
