import type { PageType } from './shots'

/** Which view of the room belongs to an address. */
export function pageTypeOf(path: string): PageType {
  if (path === '/') return 'home'
  if (path.startsWith('/about')) return 'about'
  if (path.startsWith('/projects')) return 'projects'
  if (path.startsWith('/cv')) return 'cv'
  if (path.startsWith('/blog')) return 'blog'
  return 'notFound'
}
