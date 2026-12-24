import { Freshen } from '@/components/ui/Freshen'
import { PageHead } from '@/components/ui/PageHead'
import { PostRow } from '@/components/ui/PostRow'
import { pageMetadata } from '../metadata'
import { getAllBlogPosts } from '@/utils/mdUtils'

// Refreshed from Drive (or the repo) at most every five minutes; see the
// post page.
export const revalidate = 300

export const metadata = pageMetadata({
  title: 'Blog',
  description: 'A personal journal of experiences, thoughts and the occasional technical note.',
  path: '/blog',
})

export default async function Blog() {
  const posts = await getAllBlogPosts()

  return (
    <>
      <Freshen madeAt={Date.now()} />
      <PageHead
        title="Blog"
        lede="A personal journal of experiences, thoughts and the occasional technical note. Posts are coming soon, or not very soon. I don't really know."
      />

      <section>
        <ol className="mx-auto max-w-6xl px-6 pb-20">
          {posts.map((post) => (
            <li key={post.slug} className="border-b border-[var(--rule-soft)]">
              <PostRow post={post} />
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
