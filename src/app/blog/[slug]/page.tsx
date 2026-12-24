import { notFound } from 'next/navigation'
import { Freshen } from '@/components/ui/Freshen'
import { PostMarkdown } from '@/components/ui/PostMarkdown'
import { EraLink } from '@/components/ui/ProjectLink'
import { RouteSheet } from '@/components/ui/RouteSheet'
import { pageMetadata } from '@/app/metadata'
import { getBlogPostBySlug, getAllBlogPosts, getPictureSizes, formatPostDate, formatEntryDate } from '@/utils/mdUtils'

// Posts are fetched from Drive (or the repo) and cached for five minutes, so
// an edit shows up on the live site within minutes, without a deploy.
export const revalidate = 300

export async function generateStaticParams() {
  // Pre-render what exists at build time; if the source is unreachable, build
  // anyway and render each post on its first visit instead.
  try {
    return (await getAllBlogPosts()).map((post) => ({ slug: post.slug }))
  } catch (error) {
    console.error('Could not list blog posts at build time:', error)
    return []
  }
}

// No `dynamicParams = false` here: the dev server caches the list above, so a
// post added while it runs would 404. Unknown slugs 404 via notFound() below.

// In the Next 15 App Router, params is always a Promise.
type Props = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props) {
  const post = await getBlogPostBySlug((await params).slug)
  return post ? pageMetadata({ title: post.title, description: post.excerpt || undefined, path: `/blog/${post.slug}`, image: post.photo?.src }) : {}
}

export default async function BlogPost({ params }: Props) {
  const { slug } = await params
  const post = await getBlogPostBySlug(slug)
  if (!post) notFound()
  const sizes = await getPictureSizes(slug)

  const isLog = post.entries.length > 0
  const facts = [
    ['Date', !isLog && formatPostDate(post.date)],
    ['Length', isLog ? `${post.entryCount} ${post.entryCount === 1 ? 'day' : 'days'}` : post.readTime],
    ['Updated', isLog && post.updated && formatPostDate(post.updated)],
    ['Topic', post.category],
  ].filter((f): f is [string, string] => Boolean(f[1]))

  return (
    <article>
      <Freshen madeAt={Date.now()} />
      <header className="page-head">
        <div className="mx-auto max-w-6xl px-6 pb-10 pt-6 sm:pb-12">
          <p className="quiet-links text-[0.9375rem]">
            <EraLink href="/blog" className="u-link inline-block py-1.5">
              All posts
            </EraLink>
          </p>
          <h1 className="u-display mt-4 max-w-[22ch] text-[clamp(2rem,5vw,3.5rem)] !leading-[1.02]">{post.title}</h1>
          {post.draft && (
            <p className="mt-5 w-fit border border-[var(--live-ink)] px-2 py-0.5 text-[0.875rem] text-[var(--live-ink)]">
              Draft: not on the live site
            </p>
          )}
        </div>
      </header>

      {isLog && (
        <div className="mx-auto max-w-6xl px-6 pt-10 sm:pt-12">
          <RouteSheet slug={slug} route={post.route} />
        </div>
      )}

      {/* The margin column of every page here: what this is, beside it. */}
      <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-6 py-10 sm:py-12 md:grid-cols-[17rem_minmax(0,1fr)]">
        <aside aria-label="Post details" className="md:sticky md:top-[calc(var(--bar-h)+1.5rem)] md:self-start">
          <dl className="tb">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="u-figures">{value}</dd>
              </div>
            ))}
          </dl>
        </aside>

        <div className="min-w-0 max-w-[44rem]">
          {post.body && <PostMarkdown slug={slug} sizes={sizes}>{post.body}</PostMarkdown>}

      {/* A travel log: one section per day, oldest first, the date and place
          in the margin like a logbook. Each day has an anchor
          (#2026-10-02) so a single day can be linked. */}
      {isLog && (
        <ol className={post.body ? 'mt-12' : undefined}>
          {post.entries.map((entry) => (
            <li
              key={entry.id}
              id={entry.id}
              className="border-t border-[var(--rule-soft)] py-10 first:border-t-[var(--ink)]"
            >
              <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <a
                  href={`#${entry.id}`}
                  className="u-figures u-link py-1 text-[0.9375rem]"
                >
                  Day {entry.day}
                </a>
                <p className="u-figures text-[0.875rem] text-[var(--ink-soft)]">
                  {formatEntryDate(entry.date)}
                  {entry.place && <>, {entry.place}</>}
                </p>
                {entry.draft && (
                  <span className="text-[0.875rem] text-[var(--live-ink)]">Draft</span>
                )}
              </header>
              {entry.title && (
                <h2 className="u-name mt-2 text-[clamp(1.375rem,2.6vw,1.75rem)]">{entry.title}</h2>
              )}
              <div className="mt-4">
                <PostMarkdown slug={slug} sizes={sizes}>{entry.body}</PostMarkdown>
              </div>
            </li>
          ))}
        </ol>
      )}

        </div>
      </div>
    </article>
  )
}
