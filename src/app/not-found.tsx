import type { Metadata } from 'next'
import { EraLink } from '@/components/ui/ProjectLink'
import { PageHead } from '@/components/ui/PageHead'

export const metadata: Metadata = { title: 'Page not found' }

// The stage already resolves any unrecognised path to the 'notFound' camera
// shot; this supplies the way back.
const SHEETS = [
  { href: '/', name: 'Home', what: 'The room, and who lives in it' },
  { href: '/projects', name: 'Projects', what: 'Everything I have made, by year' },
  { href: '/cv', name: 'CV', what: 'Jobs and degrees, city by city' },
  { href: '/about', name: 'About', what: 'Me, off the clock included' },
  { href: '/blog', name: 'Blog', what: 'Notes and travel logs' },
]

export default function NotFound() {
  return (
    <>
      <PageHead
        title="No such sheet"
        lede="There is no page at this address. It may have moved, or the link may be missing a letter. These are the pages that exist:"
      />
      <nav aria-label="Pages" className="mx-auto max-w-6xl px-6 pb-14">
        <ul>
          {SHEETS.map((sheet) => (
            <li key={sheet.href} className="border-b border-[var(--rule-soft)]">
              <EraLink
                href={sheet.href}
                className="row-link grid gap-x-12 gap-y-0.5 py-4 sm:grid-cols-[17rem_1fr] sm:items-baseline"
              >
                <span className="row-link__title u-name text-[1.375rem]">{sheet.name}</span>
                <span className="text-[0.9375rem] text-[var(--ink-soft)]">{sheet.what}</span>
              </EraLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
