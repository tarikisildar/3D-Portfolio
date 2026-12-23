import type { Metadata } from 'next'
import { cv } from '@/data/cv'

export const SITE_NAME = 'Tarik Isildar'
export const SITE_DESCRIPTION = cv.intro

/** What a shared link to a page shows: its own title, sentence and picture. */
export function pageMetadata({
  title,
  description = SITE_DESCRIPTION,
  path,
  image = '/images/og.jpg',
}: {
  title: string
  description?: string
  path: string
  image?: string
}): Metadata {
  const short = description.length > 200 ? `${description.slice(0, 197).replace(/\s+\S*$/, '')}…` : description
  return {
    title,
    description: short,
    alternates: { canonical: path },
    openGraph: { type: 'website', siteName: SITE_NAME, title, description: short, url: path, images: [image] },
    twitter: { card: 'summary_large_image', title, description: short, images: [image] },
  }
}
