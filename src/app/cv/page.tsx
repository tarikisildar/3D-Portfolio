import { CvSheet } from './CvSheet'
import { cvHash, cvPdf } from '../cvPdf'
import { pageMetadata } from '../metadata'

export const metadata = pageMetadata({ title: 'CV', path: '/cv' })

// "Now" on the timeline is today; a day old at most.
export const revalidate = 86400

export default function CV() {
  return <CvSheet now={new Date().toISOString().slice(0, 7)} pdf={cvPdf()} hash={cvHash} />
}
