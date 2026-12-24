'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A picture that opens full size. Diagrams and interface screenshots are drawn
 * for a page or a monitor, and in a text column their labels stop being
 * readable.
 *
 * A native <dialog>: Escape closes it, the page behind is out of reach, and
 * focus goes back to the picture. It opens fitted to the screen, or at its
 * actual size, to be scrolled, where fitting it would gain nothing. Pinching
 * works as on any page.
 */
export function Enlarge({
  src,
  title,
  width,
  height,
  children,
}: {
  src: string
  title?: string
  width: number
  height: number
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [actual, setActual] = useState(false)
  const [larger, setLarger] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])

  const onLoad = () => {
    const natural = img.current?.naturalWidth ?? 0
    const fitted = img.current?.clientWidth ?? 0
    if (natural <= fitted + 8) return
    setLarger(true)
    // On a phone, fitted is no larger than it was in the page.
    if (fitted < (button.current?.clientWidth ?? 0) * 1.15) setActual(true)
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={title ? `Full size: ${title}` : 'Show the picture full size'}
        onClick={() => setOpen(true)}
        className="enlarge"
      >
        {children}
        <span aria-hidden className="enlarge__hint">
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M7.5 1H11v3.5M4.5 11H1V7.5M11 1 7 5M1 11l4-4" />
          </svg>
        </span>
      </button>

      {open && (
        <dialog
          ref={dialog}
          aria-label={title ?? 'Picture, full size'}
          className="viewer"
          onClose={() => {
            setOpen(false)
            setActual(false)
          }}
        >
          <div className="viewer__bar">
            <p>{title}</p>
            {(larger || actual) && (
              <button type="button" onClick={() => setActual(!actual)}>
                {actual ? 'Fit to screen' : 'Actual size'}
              </button>
            )}
            <button type="button" autoFocus onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>
          <div
            className="viewer__sheet"
            data-actual={actual || undefined}
            // The empty paper around the picture closes it too.
            onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
          >
            {/* The original file, not a resized one: this is where detail matters. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={img}
              src={src}
              alt={title ?? ''}
              width={width}
              height={height}
              onLoad={onLoad}
            />
          </div>
        </dialog>
      )}
    </>
  )
}
