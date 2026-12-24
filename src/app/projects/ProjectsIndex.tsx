'use client'

import { useEffect, useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import projects, { type Project } from '@/data/projects'
import { PageHead } from '@/components/ui/PageHead'
import { Plate } from '@/components/ui/Plate'
import { imageSize } from '@/components/ui/imageSizes'
import { ProjectLink, useWithEra } from '@/components/ui/ProjectLink'
import { madeAt } from '@/components/ui/career'
import { filedUnder, formatYears, orderedProjects, summaryOf } from '@/components/ui/projectList'

/**
 * Projects as a register, the way a drawing set lists its sheets: filed by
 * year down the margin, and for each one what it is, where it was made and
 * what with. Each opens on its own page, so it can be linked to, opened in a
 * tab and shared with its own title and picture.
 *
 * Two filters, kind and tool, both kept in the URL: Back returns to the list
 * as it was, and a tool named on a project's page links to the list filtered
 * by it.
 */

type Kind = 'Software' | 'Game'
const KINDS: { value: Kind | null; label: string }[] = [
  { value: null, label: 'All' },
  { value: 'Software', label: 'Software' },
  { value: 'Game', label: 'Games' },
]

type Filters = { kind: Kind | null; tool: string | null }

export function ProjectsIndex({ lede }: { lede: string }) {
  const params = useSearchParams()
  const router = useRouter()
  const withEra = useWithEra()

  // Links from before projects had pages (/projects?project=slug).
  const old = params.get('project')
  useEffect(() => {
    if (old && projects.some((p) => p.slug === old)) router.replace(withEra(`/projects/${old}`))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [old])

  const kind = KINDS.find((k) => k.value && k.value === params.get('kind'))?.value ?? null
  const tool = projects.some((p) => p.tags.includes(params.get('tool') ?? '')) ? params.get('tool') : null

  const setFilters = (next: Filters) => {
    const url = new URL(window.location.href)
    for (const key of ['kind', 'tool'] as const) {
      const value = next[key]
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    window.history.replaceState(null, '', url)
  }

  return <ProjectsList lede={lede} kind={kind} tool={tool} setFilters={setFilters} />
}

export function ProjectsList({
  lede,
  kind = null,
  tool = null,
  setFilters = () => {},
}: { lede: string; setFilters?: (next: Filters) => void } & Partial<Filters>) {
  const inKind = useMemo(() => orderedProjects.filter((p) => !kind || p.category === kind), [kind])
  const visible = tool ? inKind.filter((p) => p.tags.includes(tool)) : inKind

  // Tools that narrow the current kind to something, with how many each has.
  const tools = useMemo(() => {
    const count = new Map<string, number>()
    for (const p of inKind) for (const t of p.tags) count.set(t, (count.get(t) ?? 0) + 1)
    return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [inKind])

  const years: { year?: number; projects: Project[] }[] = []
  for (const p of visible) {
    const year = filedUnder(p)
    if (years.at(-1)?.year === year && years.length) years.at(-1)!.projects.push(p)
    else years.push({ year, projects: [p] })
  }

  return (
    <>
      <PageHead title="Projects" lede={lede} />

      <section aria-label="Project list" className="mx-auto max-w-6xl px-6 pb-20">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-5">
          <div role="group" aria-label="Kind of project" className="-ml-3 flex">
            {KINDS.map(({ value, label }) => {
              const count = projects.filter((p) => !value || p.category === value).length
              const active = kind === value
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={active}
                  // A tool the other kind has none of would leave an empty list.
                  onClick={() =>
                    setFilters({
                      kind: value,
                      tool: projects.some((p) => (!value || p.category === value) && tool && p.tags.includes(tool))
                        ? tool
                        : null,
                    })
                  }
                  className="group px-3 py-2.5 text-[1.0625rem]"
                  style={{ fontVariationSettings: active ? '"wdth" 104, "wght" 600' : '"wdth" 100, "wght" 450' }}
                >
                  <span
                    className={`border-b-2 pb-1 transition-colors ${
                      active
                        ? 'border-[var(--ink)]'
                        : 'border-transparent text-[var(--ink-soft)] group-hover:text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </span>
                  <span className="u-figures ml-1.5 text-[0.8125rem] text-[var(--ink-soft)]">{count}</span>
                </button>
              )
            })}
          </div>

          <label className="flex items-center gap-3 text-[0.9375rem]">
            <span className="text-[var(--ink-soft)]">Built with</span>
            <select
              value={tool ?? ''}
              onChange={(e) => setFilters({ kind, tool: e.target.value || null })}
              className="h-11 border border-[var(--rule)] bg-[var(--plaster-lift)] px-3 text-[1rem] text-[var(--ink)] hover:border-[var(--ink)]"
            >
              <option value="">Anything</option>
              {tools.map(([name, n]) => (
                <option key={name} value={name}>
                  {name} ({n})
                </option>
              ))}
            </select>
          </label>
        </div>

        <p aria-live="polite" className={tool ? 'pb-5 text-[0.9375rem] text-[var(--ink-soft)]' : 'sr-only'}>
          {visible.length} {visible.length === 1 ? 'project' : 'projects'}
          {tool && ` built with ${tool}`}
          {tool && (
            <button
              type="button"
              onClick={() => setFilters({ kind, tool: null })}
              className="u-link ml-3 py-1 text-[var(--ink)]"
            >
              Show all
            </button>
          )}
        </p>

        <Previewed>
          {years.map(({ year, projects }) => (
            <li
              key={year ?? 'undated'}
              className="grid border-t border-[var(--ink)] md:grid-cols-[17rem_minmax(0,1fr)] md:gap-12"
            >
              <h2 className="u-display tabular-nums pt-5 text-[1.75rem] md:sticky md:top-[calc(var(--bar-h)+0.25rem)] md:self-start md:pt-7 md:text-[2.5rem]">
                {year ?? 'Undated'}
              </h2>
              <ol className="divide-y divide-[var(--rule-soft)]">
                {projects.map((project) => (
                  <li key={project.id} data-preview={project.slug}>
                    <ProjectRow project={project} />
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </Previewed>
      </section>
    </>
  )
}

/**
 * The list, with the picture of the row under the mouse shown large and whole
 * in the margin. Touch screens and narrow windows never see it (.preview in
 * globals.css), and it only repeats what the row already shows.
 */
function Previewed({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Project | null>(null)
  const [on, setOn] = useState(false)

  const over = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const slug = (e.target as Element).closest<HTMLElement>('[data-preview]')?.dataset.preview
    const project = projects.find((p) => p.slug === slug)
    // The last picture stays while it fades out.
    if (project) setShown(project)
    setOn(Boolean(project))
  }

  const size = shown && imageSize(shown.imageUrl)
  return (
    <>
      <ol onPointerOver={over} onPointerLeave={() => setOn(false)}>
        {children}
      </ol>
      <div aria-hidden className="preview" data-on={on || undefined}>
        {shown && size && (
          <span className="plate">
            <Image
              key={shown.slug}
              src={shown.imageUrl}
              alt=""
              width={size.width}
              height={size.height}
              sizes="30rem"
              className="max-h-[50svh] w-full bg-[var(--plaster-lift)] object-contain"
            />
            <span className="plate__marks" />
          </span>
        )}
      </div>
    </>
  )
}

function ProjectRow({ project }: { project: Project }) {
  const job = madeAt(project.slug)
  const years = formatYears(project)
  return (
    <ProjectLink
      slug={project.slug}
      className="row-link group grid grid-cols-[minmax(0,1fr)_7rem] gap-x-5 py-6 sm:grid-cols-[minmax(0,1fr)_15rem] sm:gap-x-10 md:py-7"
    >
      <div className="min-w-0">
        <h3 className="row-link__title u-name text-[clamp(1.25rem,2.2vw,1.625rem)]">{project.title}</h3>
        <span className="mt-1.5 block text-[0.875rem] text-[var(--ink-soft)]">
          {[job?.org, years.length > 4 && years].filter(Boolean).join(', ') || project.category}
        </span>
        <span className="mt-3 line-clamp-3 text-[0.9375rem] leading-relaxed max-sm:hidden">{summaryOf(project)}</span>
        <span className="mt-3 block text-[0.8125rem] text-[var(--ink-soft)]">{project.tags.join(', ')}</span>
      </div>
      <Plate src={project.imageUrl} sizes="(max-width: 640px) 7rem, 15rem" className="self-start" />
    </ProjectLink>
  )
}
