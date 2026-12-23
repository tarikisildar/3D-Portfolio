import type { Project } from '@/data/projects'
import { madeAt } from './career'
import { Plate } from './Plate'
import { ProjectLink } from './ProjectLink'
import { formatYears, summaryOf } from './projectList'

/** A project on the home page: a big picture, then its name and what it is. */
export function FeaturedProject({ project, lead = false }: { project: Project; lead?: boolean }) {
  const job = madeAt(project.slug)
  return (
    <ProjectLink slug={project.slug} className="row-link group block">
      <Plate
        src={project.imageUrl}
        aspect={lead ? '1 / 1' : '16 / 9'}
        sizes={lead ? '(max-width: 768px) 100vw, 42rem' : '(max-width: 768px) 100vw, 26rem'}
      />
      <h3
        className={`row-link__title u-name mt-5 ${
          lead ? 'text-[clamp(1.5rem,3vw,2.125rem)]' : 'text-[clamp(1.25rem,2vw,1.5rem)]'
        }`}
      >
        {project.title}
      </h3>
      <p className="mt-1.5 text-[0.875rem] text-[var(--ink-soft)]">
        {[job?.org, formatYears(project)].filter(Boolean).join(', ')}
      </p>
      <p className={`mt-3 max-w-[60ch] leading-relaxed ${lead ? 'text-[1.0625rem]' : 'text-[0.9375rem]'}`}>
        {summaryOf(project)}
      </p>
    </ProjectLink>
  )
}
