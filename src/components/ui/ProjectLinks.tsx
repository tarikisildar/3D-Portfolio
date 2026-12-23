'use client'

import type { Project } from '@/data/projects'
import { trackProjectInteraction } from '@/utils/analytics'
import { outward } from './outward'

/** Where a project can be seen outside this site. */
export function ProjectLinks({ project }: { project: Project }) {
  return (
    <ul className="space-y-1">
      {project.links?.map((link, i) => (
        <li key={link.url}>
          <a
            href={link.url}
            {...outward(link.url)}
            onClick={() =>
              trackProjectInteraction(project.title, 'external_link_click', {
                project_id: project.id,
                link_text: link.text,
                link_url: link.url,
                link_index: i,
              })
            }
            className="u-link"
          >
            {link.text}
          </a>
        </li>
      ))}
    </ul>
  )
}
