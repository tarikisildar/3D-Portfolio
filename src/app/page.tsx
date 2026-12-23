import type { Metadata } from 'next'
import { HomePage } from './HomePage'
import { pageMetadata, SITE_NAME } from './metadata'

export const metadata: Metadata = {
  ...pageMetadata({ title: `${SITE_NAME}, software engineer`, path: '/' }),
  title: { absolute: `${SITE_NAME}, software engineer` },
}

export default function Home() {
  return <HomePage />
}
