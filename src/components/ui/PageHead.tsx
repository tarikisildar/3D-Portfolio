import type { ReactNode } from 'react'

/** The top of every page: title, a sentence on what this is, and an optional side block. */
export function PageHead({
  title,
  lede,
  note,
  children,
}: {
  title: string
  lede?: ReactNode
  /** A smaller line: under the lede, or on phones after the side block. */
  note?: ReactNode
  /** Right-hand block, usually a title block. Drops below the lede on phones. */
  children?: ReactNode
}) {
  return (
    <header className="page-head">
      <div
        className={`mx-auto max-w-6xl px-6 pb-10 pt-8 sm:pb-14 sm:pt-10 ${
          children ? 'grid gap-x-12 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,29rem)]' : ''
        }`}
      >
        <div>
          <h1 className="u-display text-[clamp(2.25rem,6vw,4rem)]">{title}</h1>
          {lede && <div className="u-lede mt-4 text-[1.0625rem] text-[var(--ink-soft)]">{lede}</div>}
        </div>
        {children && <div className={note ? 'md:row-span-2' : undefined}>{children}</div>}
        {note && <p className="max-w-[62ch] text-[0.9375rem] leading-normal text-[var(--ink-soft)]">{note}</p>}
      </div>
    </header>
  )
}
