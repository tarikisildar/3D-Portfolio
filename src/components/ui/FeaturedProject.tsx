import type { Project } from '@/data/projects'
import { madeAt } from './career'
import { Plate } from './Plate'
import { ProjectLink } from './ProjectLink'
import { formatYears, summaryOf } from './projectList'

const LAYOUTS = {
  lead: { aspect: '1 / 1', sizes: '(max-width: 768px) 100vw, 42rem', title: 'text-[clamp(1.5rem,3vw,2.125rem)]' },
  card: { aspect: '16 / 9', sizes: '(max-width: 768px) 100vw, 26rem', title: 'text-[clamp(1.25rem,2vw,1.5rem)]' },
  row: { aspect: '16 / 9', sizes: '(max-width: 768px) 100vw, 42rem', title: 'text-[clamp(1.25rem,2vw,1.5rem)]' },
}

/**
 * A project on the home page: a big picture, then its name and what it is.
 * `row` puts the words beside the picture, on the same two columns the lead
 * and its neighbours stand on.
 */
export function FeaturedProject({ project, layout = 'card' }: { project: Project; layout?: keyof typeof LAYOUTS }) {
  const job = madeAt(project.slug)
  const { aspect, sizes, title } = LAYOUTS[layout]
  return (
    <ProjectLink
      slug={project.slug}
      className={`row-link group block ${
        layout === 'row' ? 'md:col-span-2 md:grid md:grid-cols-subgrid md:items-start' : ''
      }`}
    >
      <Plate src={project.imageUrl} aspect={aspect} sizes={sizes} />
      <div>
        <h3 className={`row-link__title u-name max-md:mt-5 ${layout === 'row' ? '' : 'mt-5'} ${title}`}>
          {project.title}
        </h3>
        <p className="mt-1.5 text-[0.875rem] text-[var(--ink-soft)]">
          {[job?.org, formatYears(project)].filter(Boolean).join(', ')}
        </p>
        <p
          className={`mt-3 max-w-[60ch] leading-relaxed ${layout === 'lead' ? 'text-[1.0625rem]' : 'text-[0.9375rem]'}`}
        >
          {summaryOf(project)}
        </p>
      </div>
    </ProjectLink>
  )
}
