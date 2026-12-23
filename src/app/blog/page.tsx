import { PageHead } from '@/components/ui/PageHead'
import { EraLink } from '@/components/ui/ProjectLink'
import { pageMetadata } from '../metadata'
import { getAllBlogPosts, formatPostDate } from '@/utils/mdUtils'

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
      <PageHead
        title="Blog"
        lede="A personal journal of experiences, thoughts and the occasional technical note. Posts are coming soon, or not very soon. I don't really know."
      />

      {/* An index, not a stack of cards: date on the left like a logbook,
          the post on the right. */}
      <section>
        <ol className="mx-auto max-w-6xl px-6 pb-20">
          {posts.map((post) => (
            <li key={post.slug} className="border-b border-[var(--rule-soft)]">
              <EraLink
                href={`/blog/${post.slug}`}
                className="row-link grid gap-x-12 gap-y-3 py-8 sm:py-10 md:grid-cols-[17rem_minmax(0,1fr)]"
              >
                <p className="text-[0.9375rem] text-[var(--ink-soft)] md:pt-1.5">
                  {post.draft && <span className="block text-[var(--live-ink)]">Draft</span>}
                  {/* A log is dated by its latest day: that is what is new. */}
                  <span className="u-figures block">{formatPostDate(post.updated ?? post.date) ?? 'Undated'}</span>
                  {post.category && <span className="block">{post.category}</span>}
                  <span className="block">
                    {post.entryCount
                      ? `Travel log, ${post.entryCount} ${post.entryCount === 1 ? 'day' : 'days'}`
                      : post.readTime}
                  </span>
                </p>
                <div>
                  <h2 className="row-link__title u-name text-[clamp(1.5rem,3vw,2.125rem)]">{post.title}</h2>
                  <p className="u-lede mt-3 text-[1.0625rem]">{post.excerpt}</p>
                </div>
              </EraLink>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
