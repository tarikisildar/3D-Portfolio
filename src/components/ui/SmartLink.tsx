'use client'

import { EraLink, ProjectLink } from './ProjectLink'
import { projectSlugFrom } from './career'
import { outward } from './outward'

/** A link from the data files: to a project, elsewhere on this site, or out. */
export function SmartLink({ href, children }: { href: string; children: React.ReactNode }) {
  const slug = projectSlugFrom(href)
  if (slug) return <ProjectLink slug={slug} className="u-link">{children}</ProjectLink>
  if (href.startsWith('/')) return <EraLink href={href} className="u-link">{children}</EraLink>
  return (
    <a href={href} className="u-link" {...outward(href)}>
      {children}
    </a>
  )
}
