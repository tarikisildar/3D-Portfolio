import Image from 'next/image'
import type { Project } from '@/data/projects'
import { entryId, madeAt } from './career'
import { Enlarge } from './Enlarge'
import { imageSize } from './imageSizes'
import { Lead } from './Lead'
import { Plate } from './Plate'
import { ProjectWriteUp, Text } from './ProjectContent'
import { EraLink, LandOnProject, ProjectLink } from './ProjectLink'
import { ProjectLinks } from './ProjectLinks'
import { formatYears, orderedProjects, projectAnchor, summaryOf } from './projectList'

/**
 * A project's page: what it is, a title block in the margin (when, where it
 * was made, what with, where to see it), then the write-up.
 */
export function ProjectDetail({ project }: { project: Project }) {
  const job = madeAt(project.slug)
  const summary = summaryOf(project)
  const more = project.description.slice(project.description.indexOf(summary) + summary.length).trim()
  const blocks = project.detailedContent ?? []
  const lead = project.lead
  const next = orderedProjects[(orderedProjects.indexOf(project) + 1) % orderedProjects.length]

  return (
    <article id={projectAnchor(project.slug)}>
      <LandOnProject slug={project.slug} />
      <header className="page-head">
        <div className="mx-auto max-w-6xl px-6 pb-10 pt-6 sm:pb-12">
          <p className="quiet-links text-[0.9375rem]">
            <EraLink href="/projects" className="u-link inline-block py-1.5">
              All projects
            </EraLink>
          </p>
          <h1 tabIndex={-1} className="u-display mt-4 max-w-[22ch] text-[clamp(2rem,5vw,3.5rem)] !leading-[1.02]">
            {project.title}
          </h1>
          <p className="u-lede mt-5 text-[clamp(1.0625rem,1.6vw,1.25rem)]">{summary}</p>
        </div>
      </header>

      {/* Phones read down: picture, title block, text. Wide screens keep the
          title block in the margin, beside both. */}
      <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-10 px-6 py-10 sm:py-12 md:grid-cols-[17rem_minmax(0,1fr)] md:grid-rows-[auto_1fr]">
        {lead ? (
          <Lead lead={lead} title={project.title} caption={blocks.find((b) => b.content === lead.plays)?.caption} />
        ) : (
          <Cover src={project.imageUrl} title={project.title} />
        )}

        <aside aria-label="Project details" className="md:col-start-1 md:row-span-2 md:row-start-1 md:sticky md:top-[calc(var(--bar-h)+1.5rem)] md:self-start">
          <dl className="tb">
            {project.year && (
              <div>
                <dt>Year</dt>
                <dd className="u-figures">{formatYears(project)}</dd>
              </div>
            )}
            {job && (
              <div>
                <dt>Made at</dt>
                <dd>
                  <EraLink href={`/cv#${entryId(job)}`} className="u-link">
                    {job.org}
                  </EraLink>
                  {job.role && <span className="block text-[0.875rem] text-[var(--ink-soft)]">{job.role}</span>}
                </dd>
              </div>
            )}
            <div>
              <dt>Kind</dt>
              <dd>{project.category}</dd>
            </div>
            <div>
              <dt>Built with</dt>
              <dd>
                <ul className="flex flex-wrap gap-x-4 gap-y-0.5 md:block md:space-y-0.5">
                  {project.tags.map((tag) => (
                    <li key={tag}>
                      <EraLink
                        href={`/projects?tool=${encodeURIComponent(tag)}`}
                        title={`Everything built with ${tag}`}
                        className="u-link"
                      >
                        {tag}
                      </EraLink>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
            {project.links && project.links.length > 0 && (
              <div>
                <dt>See it</dt>
                <dd>
                  <ProjectLinks project={project} />
                </dd>
              </div>
            )}
          </dl>
        </aside>

        <div className="min-w-0 space-y-10 md:col-start-2">
          {more && <Text>{more}</Text>}
          <ProjectWriteUp blocks={blocks.filter((b) => !lead?.plays || b.content !== lead.plays)} />
        </div>
      </div>

      <nav aria-label="Next project" className="border-t border-[var(--rule-soft)]">
        <ProjectLink
          slug={next.slug}
          className="row-link group mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_7rem] items-center gap-6 px-6 py-10 sm:grid-cols-[minmax(0,1fr)_15rem] md:grid-cols-[17rem_minmax(0,1fr)_15rem] md:gap-12"
        >
          <span className="col-span-2 text-[0.9375rem] text-[var(--ink-soft)] md:col-span-1">Next project</span>
          <span>
            <span className="row-link__title u-name block text-[clamp(1.375rem,3vw,2rem)]">{next.title}</span>
            <span className="u-figures mt-2 block text-[0.875rem] text-[var(--ink-soft)]">{formatYears(next)}</span>
          </span>
          <Plate src={next.imageUrl} sizes="15rem" />
        </ProjectLink>
      </nav>
    </article>
  )
}

/** The cover in its own shape, at no more than its own size. */
function Cover({ src, title }: { src: string; title: string }) {
  const { width, height, known } = imageSize(src)
  return (
    <div className="min-w-0 md:col-start-2">
      <div
        className="plate"
        style={known ? { maxWidth: `min(${width}px, ${((34 * width) / height).toFixed(1)}rem)` } : undefined}
      >
        <Enlarge src={src} title={title} width={width} height={height}>
          <Image
            data-cover
            src={src}
            alt=""
            width={width}
            height={height}
            sizes="(max-width: 768px) 100vw, 50rem"
            priority
            className="h-auto w-full"
          />
        </Enlarge>
        <span aria-hidden className="plate__marks" />
      </div>
    </div>
  )
}
