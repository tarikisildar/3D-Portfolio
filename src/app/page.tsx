import type { Metadata } from 'next'
import { Freshen } from '@/components/ui/Freshen'
import { PostRow } from '@/components/ui/PostRow'
import { getAllBlogPosts } from '@/utils/mdUtils'
import { cvPdf } from './cvPdf'
import { HomePage } from './HomePage'
import { pageMetadata, SITE_NAME } from './metadata'

export const metadata: Metadata = {
  ...pageMetadata({ title: `${SITE_NAME}, software engineer`, path: '/' }),
  title: { absolute: `${SITE_NAME}, software engineer` },
}

// For the latest post; same five minutes as the blog.
export const revalidate = 300

async function latestPost() {
  try {
    return (await getAllBlogPosts())[0]
  } catch (error) {
    // The live site keeps the page it has when refreshing it fails. Only a
    // build or the dev server has nothing to fall back on, and goes without.
    if (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build') throw error
    console.error('Could not read the latest post for the home page:', error)
    return undefined
  }
}

export default async function Home() {
  const post = await latestPost()
  return (
    <>
      <Freshen madeAt={Date.now()} />
      <HomePage cvPdf={cvPdf()} latest={post && <PostRow post={post} heading="h3" />} />
    </>
  )
}
