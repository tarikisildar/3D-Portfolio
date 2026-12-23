import Image from 'next/image'
import { formatPostDate, type BlogPostMeta } from '@/utils/mdUtils'
import { EraLink } from './ProjectLink'
import { RouteSheet } from './RouteSheet'

/**
 * A post in a list: its date in the margin like a logbook, its first photo,
 * and for a travel log the route so far. The title's link covers the whole
 * row; the days on the route sit above it.
 */
export function PostRow({ post, heading: Heading = 'h2' }: { post: BlogPostMeta; heading?: 'h2' | 'h3' }) {
  return (
    <article className="post-row group grid gap-x-12 gap-y-3 py-8 sm:py-10 md:grid-cols-[17rem_minmax(0,1fr)]">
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
      <div className={post.photo ? 'grid grid-cols-[minmax(0,1fr)_6.5rem] gap-x-6 sm:grid-cols-[minmax(0,1fr)_11rem] sm:grid-rows-[auto_1fr] sm:gap-x-12' : undefined}>
        <div className="min-w-0">
          <Heading className="u-name text-[clamp(1.5rem,3vw,2.125rem)]">
            <EraLink href={`/blog/${post.slug}`} className="post-row__link">
              {post.title}
            </EraLink>
          </Heading>
          <p className="u-lede mt-3 text-[1.0625rem]">{post.excerpt}</p>
        </div>
        {post.photo && (
          // Phone photos, mostly upright: filled, where a Plate would show them small on a mat.
          <div className="plate self-start sm:row-span-2">
            <div className="relative aspect-[4/5] overflow-hidden bg-[var(--plaster-deep)]">
              <Image src={post.photo.src} alt="" fill sizes="11rem" className="object-cover" />
            </div>
            <span aria-hidden className="plate__marks" />
          </div>
        )}
        <div className="min-w-0 max-sm:col-span-full">
          <RouteSheet slug={post.slug} route={post.route} small />
        </div>
      </div>
    </article>
  )
}
