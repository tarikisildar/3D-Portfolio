import { AboutPage } from './AboutPage'
import { pageMetadata } from '../metadata'

export const metadata = pageMetadata({ title: 'About', path: '/about' })

export default function About() {
  return <AboutPage />
}
