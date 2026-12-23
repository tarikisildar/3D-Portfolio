import { createHash } from 'node:crypto'
import { chapters } from '@/data/chapters'
import { cv } from '@/data/cv'
import made from '@/data/cv-pdf.json'
import { professional } from '@/data/links'

/** Fingerprint of everything the CV says. `npm run cv-pdf` stores it with the file it makes. */
export const cvHash = createHash('sha256')
  .update(JSON.stringify([cv, professional, chapters.map((c) => [c.id, c.city, c.period])]))
  .digest('hex')
  .slice(0, 16)

/**
 * The CV as a file, or null if the CV has changed since it was made: better no
 * download than one that disagrees with the page. For server components.
 */
export function cvPdf() {
  if (made.hash === cvHash) return made.file
  console.warn('The CV has changed since its PDF was made, so "Download PDF" is hidden. Run: npm run cv-pdf')
  return null
}
