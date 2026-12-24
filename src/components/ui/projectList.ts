import projects, { type Project } from '@/data/projects'

/** Years a project covers, first to last; empty if undated. */
const yearsOf = (p: Project) => (p.year?.match(/\d{4}/g) ?? []).map(Number)

/** The year a project is filed under: the last one it covers. */
export const filedUnder = (p: Project) => yearsOf(p).at(-1)

/** '2021–2024', whichever dash it was typed with. */
export const formatYears = (p: Project) => yearsOf(p).join('–')

/**
 * Newest first by year: a span counts by its last year ('2021–2024' as 2024),
 * then by its first, then newest-added. Undated projects go last.
 */
function byYear(a: Project, b: Project) {
  const [ya, yb] = [yearsOf(a), yearsOf(b)]
  if (!ya.length || !yb.length) return yb.length - ya.length || b.id - a.id
  return yb[yb.length - 1] - ya[ya.length - 1] || yb[0] - ya[0] || b.id - a.id
}

/** Every project, in the order the index lists them. */
export const orderedProjects = [...projects].sort(byYear)

/** First paragraph of the description; the rest belongs in the write-up. */
export const summaryOf = (p: Project) => p.description.split('\n')[0].trim()

/** Element id of a project's write-up: what a trip to it settles on. */
export const projectAnchor = (slug: string) => `project-${slug}`
