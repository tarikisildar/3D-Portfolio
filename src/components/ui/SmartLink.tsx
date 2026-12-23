'use client'

import { EraLink, ProjectLink } from './ProjectLink'
import { projectSlugFrom } from './career'

/** A link from the data files: to a project, elsewhere on this site, or out. */
export function SmartLink({ href, children }: { href: string; children: React.ReactNode }) {
  const slug = projectSlugFrom(href)
  if (slug) return <ProjectLink slug={slug} className="u-link">{children}</ProjectLink>
  if (href.startsWith('/')) return <EraLink href={href} className="u-link">{children}</EraLink>
  return (
    <a
      href={href}
      className="u-link"
      {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
    </a>
  )
}
