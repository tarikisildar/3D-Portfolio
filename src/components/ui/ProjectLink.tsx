'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useLayoutEffect, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import projects from '@/data/projects'
import { DEFAULT_CHAPTER_ID } from '@/data/chapters'
import { useChapter } from '@/components/three/ChapterContext'
import { topFor, useStageNavigation } from '@/components/three/useStageNavigation'
import { trackProjectInteraction } from '@/utils/analytics'
import { projectAnchor } from './projectList'

/** Links carry the era, like the rest of the navigation, so a reload lands in the same room. */
export function useWithEra() {
  const { chapter } = useChapter()
  return (href: string) => {
    if (!href.startsWith('/') || chapter.id === DEFAULT_CHAPTER_ID) return href
    const [path, hash] = href.split('#')
    return `${path}${path.includes('?') ? '&' : '?'}era=${chapter.id}${hash ? `#${hash}` : ''}`
  }
}

/** next/link for this site's own pages, keeping the era. */
export function EraLink({ href, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  return <Link href={useWithEra()(href)} {...props} />
}

/** The project a click inside the projects section is on its way to, and who to tell when it lands. */
let landing: { slug: string; landed: () => void } | null = null

/** The project whose title takes the keyboard's focus when its page arrives, from anywhere on the site. */
let arriving: string | null = null

/** Longest a click may hold the old page while the new one loads. */
const MAX_HOLD = 700

/**
 * Swap to a project's page with its picture carried across: the thumbnail
 * that was clicked grows into the cover. Falls back to a plain swap where the
 * browser has no view transitions, or with reduced motion.
 */
function carryPicture(link: HTMLElement, slug: string, go: () => void) {
  const landed = new Promise<void>((resolve) => {
    landing = { slug, landed: resolve }
  })
  const thumb = link.querySelector<HTMLElement>('.plate__frame')
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!thumb || still || !document.startViewTransition) return go()

  let cover: HTMLElement | null = null
  thumb.style.viewTransitionName = 'cover'
  const transition = document.startViewTransition(async () => {
    go()
    await Promise.race([landed, new Promise((r) => setTimeout(r, MAX_HOLD))])
    thumb.style.viewTransitionName = ''
    cover = document.getElementById(projectAnchor(slug))?.querySelector<HTMLElement>('[data-cover]') ?? null
    if (!cover) return
    cover.style.viewTransitionName = 'cover'
    // The thumbnail's file is already here; the larger one may not be.
    const src = thumb.querySelector('img')?.currentSrc
    if (src) cover.style.background = `url("${src}") 0 0 / 100% 100%`
  })
  transition.finished
    .catch(() => {})
    .finally(() => {
      thumb.style.viewTransitionName = ''
      if (!cover) return
      cover.style.viewTransitionName = ''
      cover.style.background = ''
    })
}

/**
 * A link to a project's page. An ordinary link (new tab, copy, middle click
 * all work); a plain click travels there:
 *
 *  - from another section, through the room, to the projects shot and down;
 *  - from the projects pages, straight to the write-up, since the camera is
 *    already in the right place and there is nothing to watch.
 */
export function ProjectLink({
  slug,
  children,
  className,
}: {
  slug: string
  children: ReactNode
  className?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const travel = useStageNavigation()
  const href = useWithEra()(`/projects/${slug}`)

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    const project = projects.find((p) => p.slug === slug)
    if (project) {
      trackProjectInteraction(project.title, 'expand', { project_id: project.id, category: project.category })
    }
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    arriving = slug
    if (pathname.startsWith('/projects')) {
      carryPicture(e.currentTarget, slug, () => router.push(href, { scroll: false }))
    } else {
      travel(href, projectAnchor(slug))
    }
  }

  return (
    <Link href={href} onClick={onClick} className={className}>
      {children}
    </Link>
  )
}

/**
 * On a project's page: puts the write-up under the top bar before the first
 * paint, and starts the keyboard and screen readers at its title.
 */
export function LandOnProject({ slug }: { slug: string }) {
  useLayoutEffect(() => {
    const el = document.getElementById(projectAnchor(slug))
    if (arriving === slug) {
      arriving = null
      el?.querySelector('h1')?.focus({ preventScroll: true })
    }
    if (landing?.slug !== slug) return
    const { landed } = landing
    landing = null
    if (el) window.scrollTo({ top: topFor(el), behavior: 'instant' })
    landed()
  }, [slug])
  return null
}
