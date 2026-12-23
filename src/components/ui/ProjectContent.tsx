'use client'

import Image from 'next/image'
import { useState, type ReactNode } from 'react'
import type { DetailedContent } from '@/data/projects'
import { imageSize } from './imageSizes'

/**
 * A project's write-up: text, images, videos, PDFs and embedded pages, in the
 * order they were written.
 *
 * Text keeps a reading measure; media takes the full column. Anything that
 * comes from another site (YouTube, Drive, a playable game) is a still with a
 * play button until it is asked for. One project has nine Drive players, and
 * they used to load together with the page.
 *
 * `scalePercent` narrows a block on wide screens only.
 */

const isYouTube = (url: string) => url.includes('youtube.com') || url.includes('youtu.be')
const isVideoFile = (url: string) => /\.(mp4|webm|m4v|mov)(\?.*)?$/i.test(url)
const isInstagram = (url: string) => /(^|\.)instagram\.com\//i.test(url.replace(/^https?:\/\//, ''))

const driveId = (url: string) =>
  url.includes('drive.google.com')
    ? (url.match(/(?:\/file\/d\/|[?&]id=)([a-zA-Z0-9_-]+)/)?.[1] ?? null)
    : null

/** `npm run videos` writes a poster frame for every video it compresses. */
const posterFor = (url: string) => {
  const match = url.match(/^\/videos\/([^/]+)\.[a-z0-9]+$/i)
  return match ? `/videos/posters/${match[1]}.jpg` : undefined
}

/** '1h2m3s', '90s' or '90' -> seconds. */
function toSeconds(value: string) {
  if (/^\d+$/.test(value)) return Number(value)
  const part = (unit: string) => Number(value.match(new RegExp(`(\\d+)${unit}`))?.[1] ?? 0)
  return part('h') * 3600 + part('m') * 60 + part('s')
}

function youTube(url: string) {
  try {
    const u = new URL(url)
    const id = url.includes('youtu.be') ? u.pathname.split('/').pop() : u.searchParams.get('v')
    const start = toSeconds(u.searchParams.get('t') ?? u.searchParams.get('start') ?? '0')
    return {
      // The cookie-free host, and only once someone presses play.
      embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1${start ? `&start=${start}` : ''}`,
      still: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    }
  } catch {
    return { embed: url, still: undefined }
  }
}

const isPortrait = (ratio?: string) => {
  const [w, h] = (ratio ?? '16/9').split('/').map(Number)
  return h > w
}

const isMedia = (block: DetailedContent) => block.type === 'video' || block.type === 'image'

/** Neighbouring videos or images are shown as a set; neighbouring texts read on. */
function groupBlocks(blocks: DetailedContent[]) {
  const groups: DetailedContent[][] = []
  for (const block of blocks) {
    const last = groups.at(-1)
    if (last && (isMedia(block) || block.type === 'text') && last[0].type === block.type) last.push(block)
    else groups.push([block])
  }
  return groups
}

export function ProjectWriteUp({ blocks }: { blocks: DetailedContent[] }) {
  return (
    <div className="space-y-10">
      {groupBlocks(blocks).map((group, i) => {
        if (group[0].type === 'text') return <Text key={i}>{group.map((b) => b.content).join('\n\n')}</Text>
        if (group.length === 1) return <Block key={i} content={group[0]} />
        const portrait = group.every((b) => isPortrait(b.aspectRatio))
        return (
          <div
            key={i}
            className={`grid gap-x-5 gap-y-7 ${
              portrait
                ? 'max-w-[40rem] grid-cols-2'
                : group.length > 4
                  ? 'grid-cols-2 lg:grid-cols-3'
                  : 'sm:grid-cols-2'
            }`}
          >
            {group.map((block, j) => (
              <Block key={j} content={block} inSet />
            ))}
          </div>
        )
      })}
    </div>
  )
}

function Block({ content, inSet = false }: { content: DetailedContent; inSet?: boolean }) {
  const src = content.content
  const caption = content.caption

  switch (content.type) {
    case 'image': {
      const { width, height } = imageSize(src)
      return (
        <Figure content={content} inSet={inSet}>
          <Image
            src={src}
            alt={caption || ''}
            width={width}
            height={height}
            sizes="(max-width: 768px) 100vw, 50rem"
            className="h-auto w-full bg-[var(--plaster-deep)]"
          />
        </Figure>
      )
    }

    case 'video': {
      if (isVideoFile(src)) {
        // A shipped file, in its own shape: a portrait reel gets a portrait
        // frame capped in height, not a letterbox the width of the page.
        const portrait = isPortrait(content.aspectRatio)
        return (
          <Figure content={content} inSet={inSet}>
            <video
              src={src}
              poster={content.poster ?? posterFor(src)}
              controls
              playsInline
              preload="none"
              aria-label={caption || 'Project video'}
              className="w-full bg-[var(--ink)] object-contain"
              style={{
                aspectRatio: content.aspectRatio || '16/9',
                ...(portrait && !inSet ? { maxHeight: 'min(80vh, 44rem)', width: 'auto' } : {}),
              }}
            />
          </Figure>
        )
      }
      if (isInstagram(src)) {
        // Instagram refuses plain iframe embeds; link out instead.
        return (
          <p>
            <a href={src} target="_blank" rel="noopener noreferrer" className="u-link">
              {caption || 'Watch on Instagram'}
            </a>
          </p>
        )
      }
      const id = driveId(src)
      const { embed, still } = isYouTube(src)
        ? youTube(src)
        : id
          ? {
              embed: `https://drive.google.com/file/d/${id}/preview`,
              still: `https://drive.google.com/thumbnail?id=${id}&sz=w1200`,
            }
          : { embed: src, still: undefined }
      return (
        <Figure content={content} inSet={inSet}>
          <OnRequest src={embed} still={still} title={caption || 'Video'} action="Play video" small={inSet} />
        </Figure>
      )
    }

    case 'pdf': {
      const id = driveId(src)
      return (
        <Figure content={content} inSet={inSet}>
          <OnRequest
            src={id ? `https://drive.google.com/file/d/${id}/preview` : src}
            title={caption || 'PDF'}
            action="Open PDF here"
            tall
          />
        </Figure>
      )
    }

    case 'web':
      return (
        <Figure content={content} inSet={inSet}>
          <OnRequest
            src={src}
            title={caption || 'Embedded page'}
            action="Play it here"
            sandbox="allow-same-origin allow-scripts"
            tall
          />
        </Figure>
      )

    default:
      return null
  }
}

function Figure({
  content,
  children,
  inSet,
}: {
  content: DetailedContent
  children: ReactNode
  inSet: boolean
}) {
  return (
    <figure
      className="min-w-0 max-md:!w-full"
      style={content.scalePercent && !inSet ? { width: `${content.scalePercent}%` } : undefined}
    >
      {children}
      {content.caption && (
        <figcaption className="mt-2 text-[0.8125rem] leading-snug text-[var(--ink-soft)]">
          {content.caption}
        </figcaption>
      )}
    </figure>
  )
}

/** A still and a button; the other site's page loads in its place when pressed. */
function OnRequest({
  src,
  still,
  title,
  action,
  sandbox,
  tall = false,
  small = false,
}: {
  src: string
  still?: string
  title: string
  action: string
  sandbox?: string
  tall?: boolean
  small?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [noStill, setNoStill] = useState(!still)
  const shape = tall ? 'h-[min(75svh,38rem)]' : 'aspect-video'

  if (open) {
    return (
      <div className={`overflow-hidden bg-[var(--ink)] ${shape}`}>
        <iframe
          src={src}
          title={title}
          sandbox={sandbox}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          autoFocus
        />
      </div>
    )
  }

  const play = (
    <svg aria-hidden viewBox="0 0 10 12" className="h-3 w-2.5 shrink-0 fill-current">
      <path d="M0 0 10 6 0 12Z" />
    </svg>
  )

  // Nothing to look at yet: a bar, not an empty frame.
  if (noStill) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${action}: ${title}`}
        className="flex w-full items-center gap-3 border border-[var(--ink)] bg-[var(--plaster-lift)] px-4 py-4 text-left transition-colors hover:bg-[var(--ink)] hover:text-[var(--plaster)]"
      >
        {play}
        {action}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`${action}: ${title}`}
      className={`group relative block w-full overflow-hidden bg-[var(--ink)] ${shape}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={still}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setNoStill(true)}
        className="h-full w-full object-cover"
      />
      <span
        className={`absolute flex items-center gap-2.5 bg-[var(--plaster)] text-[var(--ink)] transition-colors group-hover:bg-[var(--ink)] group-hover:text-[var(--plaster)] ${
          small ? 'bottom-2 left-2 p-2.5' : 'bottom-4 left-4 px-4 py-2.5 text-[0.9375rem]'
        }`}
      >
        {play}
        {!small && action}
      </span>
    </button>
  )
}

const BULLET = /^\s*[-•]\s+/

/**
 * Plain text with the two habits it is written with: blank lines between
 * paragraphs, and lines starting with "-" or "•" as a list. A line ending in
 * a colon right before a list introduces it.
 */
export function Text({ children }: { children: string }) {
  const parts: ({ list: string[] } | { text: string })[] = []
  for (const line of children.split('\n')) {
    if (!line.trim()) {
      const last = parts.at(-1)
      if (last && 'text' in last && last.text) parts.push({ text: '' })
      continue
    }
    const last = parts.at(-1)
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, '')
      if (last && 'list' in last) last.list.push(item)
      else parts.push({ list: [item] })
    } else if (last && 'text' in last) last.text = last.text ? `${last.text} ${line.trim()}` : line.trim()
    else parts.push({ text: line.trim() })
  }
  const filled = parts.filter((p) => 'list' in p || p.text)

  return (
    <div className="max-w-[66ch] space-y-4 text-[1.0625rem] leading-[1.65]">
      {filled.map((part, i) => {
        if ('list' in part) {
          return (
            <ul key={i} className="space-y-2">
              {part.list.map((item) => (
                <li key={item} className="relative pl-6">
                  <span aria-hidden className="absolute left-0 top-[0.8em] h-px w-3 bg-[var(--ink)]" />
                  {item}
                </li>
              ))}
            </ul>
          )
        }
        const next = filled[i + 1]
        const introduces = part.text.endsWith(':') && next && 'list' in next
        return (
          <p key={i} className={introduces ? 'u-name !leading-snug' : undefined}>
            {part.text}
          </p>
        )
      })}
    </div>
  )
}
