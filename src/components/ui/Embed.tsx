'use client'

import { useEffect, useRef } from 'react'

/**
 * Another site's player or page, loaded because someone pressed a button. The
 * button is gone by then, so the keyboard moves on to what replaced it.
 */
export function Embed({ src, title, sandbox }: { src: string; title: string; sandbox?: string }) {
  const ref = useRef<HTMLIFrameElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return (
    <iframe
      ref={ref}
      src={src}
      title={title}
      sandbox={sandbox}
      className="h-full w-full"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowFullScreen
    />
  )
}

export function PlayMark() {
  return (
    <svg aria-hidden viewBox="0 0 10 12" className="h-3 w-2.5 shrink-0 fill-current">
      <path d="M0 0 10 6 0 12Z" />
    </svg>
  )
}
