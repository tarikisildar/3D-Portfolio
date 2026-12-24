'use client'

import Image from 'next/image'
import { trackButtonClick } from '@/utils/analytics'
import { useChapter } from '@/components/three/ChapterContext'
import { ChapterMissing } from '@/components/ui/ChapterMissing'
import { DEFAULT_PHOTOS } from '@/data/about'
import { outward } from '@/components/ui/outward'
import { everywhere, teams } from '@/data/links'

export function AboutPage() {
  // The About page is versioned per chapter: each era has its own bio, so
  // moving through the timeline is a look back at who I was then.
  const { chapter } = useChapter()
  const aboutData = chapter.content.about

  if (!aboutData) return <ChapterMissing section="An About page" />

  const photos = aboutData.photos ?? DEFAULT_PHOTOS

  return (
    <>
      <section className="page-head">
        {/* On a phone the portrait sits beside the name, so who this is fits
            on the first screen; wide screens give it the margin column. */}
        <div className="mx-auto grid max-w-6xl grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-5 gap-y-7 px-6 pb-14 pt-8 sm:pb-20 sm:pt-10 md:grid-cols-[17rem_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:items-start md:gap-x-12">
          <div className="relative aspect-[4/5] overflow-hidden bg-[var(--plaster-deep)] md:row-span-2">
            <Image
              src={aboutData.profilePic}
              alt={aboutData.name}
              fill
              sizes="(max-width: 768px) 7rem, 17rem"
              className="object-cover"
              priority
            />
          </div>
          <div>
            <h1 className="u-display text-[clamp(2.25rem,6vw,4rem)]">{aboutData.name}</h1>
            <p className="u-name mt-3 text-[1.0625rem] md:text-[1.25rem]">
              {/* Keeps the dash off the start of a line. */}
              {aboutData.title.replace(' - ', '\u00a0- ')}
            </p>
          </div>
          <div className="space-y-5 max-md:col-span-2 md:mt-1">
            {aboutData.bio.map((paragraph, i) => (
              <p key={i} className={`u-lede ${i === 0 ? 'text-[clamp(1.125rem,2vw,1.375rem)]' : 'text-[1.0625rem]'}`}>
                {paragraph}
              </p>
            ))}
          </div>
        </div>
      </section>

      {/* Photos with their captions underneath, where they can be read,
          rather than white text on a black gradient across the picture. */}
      <section>
        <div className="mx-auto max-w-6xl px-6 pb-6 pt-14 sm:pt-20">
          <h2 className="u-title">
            Off the clock
          </h2>
          <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4">
            {photos.map((photo) => {
              const figure = (
                <figure>
                  <div className="relative aspect-[4/5] overflow-hidden bg-[var(--plaster-deep)]">
                    <Image
                      src={photo.src}
                      alt={photo.caption}
                      fill
                      sizes="(max-width: 1024px) 50vw, 18rem"
                      className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </div>
                  <figcaption className="mt-3 text-[0.875rem] leading-snug">
                    {photo.href ? <span className="u-link">{photo.caption}</span> : photo.caption}
                  </figcaption>
                </figure>
              )
              return (
                <li key={photo.src}>
                  {photo.href ? (
                    <a
                      href={photo.href}
                      {...outward(photo.href)}
                      className="group block"
                    >
                      {figure}
                    </a>
                  ) : (
                    figure
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      {/* A ruled list, like a directory board, instead of a row of
          brand-coloured app icons: this page's palette is the room's. */}
      <section>
        <div className="mx-auto max-w-6xl px-6 py-14 sm:py-20">
          <h2 className="u-title">
            Elsewhere
          </h2>
          <ul className="mt-6 border-t border-[var(--ink)]">
            {everywhere.map((link) => {
              return (
                <li key={link.href} className="border-b border-[var(--rule-soft)]">
                  <a
                    href={link.href}
                    {...outward(link.href)}
                    onClick={
                      link === teams
                        ? () => trackButtonClick('teams_button', 'about_page', { type: 'rickroll' })
                        : undefined
                    }
                    className="row-link grid gap-x-12 gap-y-1 py-3.5 md:grid-cols-[17rem_minmax(0,1fr)] md:items-baseline"
                  >
                    <span className="row-link__title u-name text-[1.125rem]">{link.label}</span>
                    <span className="grid gap-x-8 text-[0.9375rem] sm:grid-cols-[14rem_minmax(0,1fr)]">
                      <span>
                        <span className="u-link">{link.detail}</span>
                      </span>
                      {link.aside && <span className="text-[var(--ink-soft)]">{link.aside}</span>}
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        </div>
      </section>
    </>
  )
}
