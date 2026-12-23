'use client'

import Image from 'next/image'
import { useState } from 'react'

/**
 * A picture mounted on the sheet, with crop marks.
 *
 * Project covers come in every shape: a 16:9 screenshot, a square login page,
 * a wide diagram, a cut-out. Cropping them all to one frame made half of them
 * unreadable, so the frame adapts instead: a picture near the frame's own
 * shape fills it, anything else is shown whole, and the space around it takes
 * the colour of the picture's own edge. It is read off the picture as it
 * loads, so a new project needs no extra settings.
 */
export function Plate({
  src,
  alt = '',
  sizes,
  aspect = '16 / 10',
  priority = false,
  marks = true,
  className = '',
}: {
  src: string
  alt?: string
  sizes: string
  aspect?: string
  priority?: boolean
  marks?: boolean
  className?: string
}) {
  const [whole, setWhole] = useState<{ edge?: string } | null>(null)

  const onLoad = (img: HTMLImageElement) => {
    const [w, h] = aspect.split('/').map(Number)
    const shape = img.naturalWidth / img.naturalHeight / (w / h)
    if (shape < 0.7 || shape > 1.35) setWhole({ edge: edgeColour(img) })
  }

  return (
    <span className={`plate ${className}`}>
      <span className="plate__frame" style={{ aspectRatio: aspect, backgroundColor: whole?.edge }}>
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          onLoad={(e) => onLoad(e.currentTarget)}
          className={whole ? 'object-contain' : 'object-cover'}
        />
      </span>
      {marks && <span aria-hidden className="plate__marks" />}
    </span>
  )
}

/** The picture's top-left pixel, unless it is see-through. */
function edgeColour(img: HTMLImageElement) {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    ctx.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    return a > 250 ? `rgb(${r} ${g} ${b})` : undefined
  } catch {
    return undefined
  }
}
