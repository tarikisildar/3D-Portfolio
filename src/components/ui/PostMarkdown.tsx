import type { CSSProperties } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import remarkGfm from 'remark-gfm'
import type { Element, ElementContent } from 'hast'
import { resolvePostUrl } from '@/utils/mdUtils'
import { SpotifySong } from './SpotifySong'

/**
 * Markdown for a blog post or a travel-log day, in the room's palette.
 *
 * Three things beyond plain Markdown:
 *  - ./photo.jpg resolves to the post's own folder (see resolvePostUrl).
 *  - A paragraph made only of images becomes a photo grid, so a day's
 *    pictures can simply be listed one per line:
 *
 *      ![Fushimi Inari at 6am](./inari.jpg)
 *      ![The long way down](./steps.jpg)
 *      ![Lunch](./udon.jpg)
 *  - A `spotify:` line becomes a song to play (see normaliseBody in mdUtils).
 */

const isBlank = (n: ElementContent) => n.type === 'text' && !n.value.trim()
const isImage = (n: ElementContent) => n.type === 'element' && n.tagName === 'img'
const isBreak = (n: ElementContent) => n.type === 'element' && n.tagName === 'br'

/** How many images a paragraph holds, if it holds nothing else; otherwise 0. */
function imageOnlyCount(node?: Element) {
  const kids = node?.children ?? []
  return kids.every((n) => isImage(n) || isBlank(n) || isBreak(n)) ? kids.filter(isImage).length : 0
}

const KINDS: Record<string, string> = { track: 'A song', album: 'An album', playlist: 'A playlist', artist: 'An artist', episode: 'An episode', show: 'A podcast' }

/** Its title comes from Spotify, but asked for by the server and kept for a week. */
async function Song({ spotify, caption }: { spotify: string; caption?: string }) {
  const [kind, id] = spotify.split('/')
  let title = `${KINDS[kind] ?? 'Music'} on Spotify`
  // Twice, as a busy build can miss the first answer. It plays without a title, too.
  for (let tries = 0; tries < 2; tries++) {
    try {
      const answer = await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/${kind}/${id}`, {
        next: { revalidate: 7 * 24 * 60 * 60 },
        signal: AbortSignal.timeout(5000),
      })
      if (answer.ok) title = (await answer.json()).title || title
      break
    } catch {}
  }
  return <SpotifySong kind={kind} id={id} title={title} caption={caption || undefined} />
}

type Props = {
  slug: string
  /** By address. Holds a picture's place while it loads, so the text below stays put. */
  sizes?: Record<string, [number, number]>
  children: string
}

export function PostMarkdown({ slug, sizes = {}, children }: Props) {
  return (
    <div className="u-prose prose prose-lg max-w-none">
      <ReactMarkdown
        rehypePlugins={[rehypeRaw]}
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => resolvePostUrl(slug, url)}
        components={{
          p: ({ node, children }) => {
            const images = imageOnlyCount(node)
            // One picture stands alone (a <figure> can't sit inside a <p>);
            // several become a grid.
            if (images === 1) return <>{children}</>
            if (images > 1) return <div className="u-gallery not-prose">{children}</div>
            return <p>{children}</p>
          },
          div: ({ node, ...props }) => {
            const { dataSpotify, dataCaption } = node?.properties ?? {}
            return dataSpotify ? <Song spotify={String(dataSpotify)} caption={String(dataCaption ?? '')} /> : <div {...props} />
          },
          img: ({ src, alt }) => (
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src as string}
                alt={alt ?? ''}
                loading="lazy"
                style={sizes[src as string] && ({ '--w': sizes[src as string][0], '--h': sizes[src as string][1] } as CSSProperties)}
              />
              {alt && <figcaption>{alt}</figcaption>}
            </figure>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
