'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import type { ProjectLead } from '@/data/projects'
import { Embed, PlayMark } from './Embed'
import { imageSize } from './imageSizes'
import { isVideoFile, playerFor } from './media'

/**
 * What a project opens with: the work, moving, inside the crop marks.
 *
 * The loop is silent and short, runs only while it is in view, and can be
 * paused. With reduced motion it waits to be started, and nothing of it is
 * downloaded before it plays. `plays` is the whole video, in the same frame.
 */
export function Lead({ lead, title, caption }: { lead: ProjectLead; title: string; caption?: string }) {
  const { width, height } = imageSize(lead.still)
  const [whole, setWhole] = useState(false)
  const [playing, setPlaying] = useState(false)
  /** Set once someone has used the button; from then on it is their choice. */
  const chosen = useRef<'play' | 'pause' | null>(null)
  const loop = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = loop.current
    if (!video) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    const watch = new IntersectionObserver(
      ([entry]) => {
        const wanted = chosen.current ? chosen.current === 'play' : !still.matches
        // Refused in some battery-saving modes; the button then offers it.
        if (entry.isIntersecting && wanted) video.play().catch(() => {})
        else video.pause()
      },
      { threshold: 0.3 }
    )
    watch.observe(video)
    return () => watch.disconnect()
  }, [whole])

  const toggle = () => {
    const video = loop.current
    if (!video) return
    chosen.current = video.paused ? 'play' : 'pause'
    if (video.paused) video.play().catch(() => {})
    else video.pause()
  }

  return (
    <figure className="min-w-0 md:col-start-2">
      {/* As large as the column and the window allow, in the picture's shape. */}
      <div
        className="plate"
        style={{ maxWidth: `min(${lead.loop ? 900 : width}px, min(40rem, 76svh) * ${(width / height).toFixed(4)})` }}
      >
        <div
          data-cover
          className="relative overflow-hidden bg-[var(--ink)]"
          style={{ aspectRatio: `${width} / ${height}` }}
        >
          {whole && lead.plays ? (
            <Whole src={lead.plays} title={caption ?? title} poster={lead.still} />
          ) : (
            <>
              {lead.loop ? (
                <video
                  ref={loop}
                  src={lead.loop}
                  poster={lead.still}
                  muted
                  loop
                  playsInline
                  preload="none"
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  aria-label={caption ?? `${title}, a short silent clip`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Image
                  src={lead.still}
                  alt={caption ?? ''}
                  fill
                  priority
                  sizes="(max-width: 768px) 100vw, 50rem"
                  className="object-cover"
                />
              )}
              <div className="lead__controls" data-still={!lead.loop || undefined}>
                {lead.loop && (
                  <button type="button" onClick={toggle} aria-label={playing ? 'Pause the clip' : 'Play the clip'}>
                    {playing ? (
                      <svg aria-hidden viewBox="0 0 10 12" className="h-3 w-2.5 fill-current">
                        <path d="M0 0h3.5v12H0zM6.5 0H10v12H6.5z" />
                      </svg>
                    ) : (
                      <PlayMark />
                    )}
                  </button>
                )}
                {lead.plays && (
                  <button type="button" onClick={() => setWhole(true)}>
                    {!lead.loop && <PlayMark />}
                    {lead.loop ? 'Full video' : 'Play video'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
        <span aria-hidden className="plate__marks" />
      </div>
      {caption && (
        <figcaption className="mt-3 text-[0.8125rem] leading-snug text-[var(--ink-soft)]">{caption}</figcaption>
      )}
    </figure>
  )
}

function Whole({ src, title, poster }: { src: string; title: string; poster: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  if (!isVideoFile(src)) return <Embed src={playerFor(src).src} title={title} />
  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      controls
      autoPlay
      playsInline
      aria-label={title}
      className="h-full w-full object-contain"
    />
  )
}
