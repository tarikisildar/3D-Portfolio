'use client'

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { DEFAULT_CHAPTER_ID, getChapter, type Chapter } from '@/data/chapters'
import { useChapter } from '../ChapterContext'
import { DrawingSheet } from '../DrawingSheet'
import { useProcrastinate } from '../ProcrastinateContext'
import { lightStore } from '../apartment/lightStore'
import { pageTypeOf } from '../pages'
import { arrival, useArrival } from './arrival'
import { readsAvif } from './avif'
import { createDownloads } from './downloads'
import { early, sunHeight } from './early'
import { fitCamera, floorToScreen, fovForAspect, overviewInsets, pickAngle } from './overview'
import { drawPlan, earlyData } from './planDrawing'
import styles from './StageSheet.module.css'

/**
 * The stage before there is anything on it: a sheet of paper with the plan of
 * the flat being drawn on it.
 *
 * All of it is in the HTML the server sends, so it is there at the first paint,
 * with or without JavaScript. The room is drawn underneath and takes over when
 * it is ready; see arrival.ts.
 *
 * What the script in the page changes (paths, percentage, night) is kept away
 * from React: it lives in markup React does not look into and in attributes it
 * was told to ignore, so there is nothing for hydration to disagree with.
 */
const entrance = getChapter(DEFAULT_CHAPTER_ID)

function onServer() {
  if (typeof window !== 'undefined') return { plan: '', script: '' }
  const data = earlyData(entrance)
  if (!data) return { plan: '', script: '' }
  const tools = { createDownloads, fovForAspect, fitCamera, floorToScreen, overviewInsets, pickAngle, sunHeight, readsAvif }
  const list = Object.entries(tools).map(([name, tool]) => `${name}:${tool}`)
  return {
    plan: drawPlan(entrance),
    script: `(${early})(${JSON.stringify(data)},{${list.join()}})`.replace(/<\/(script)/gi, '<\\/$1'),
  }
}
const html = onServer()
// Made once: React writes innerHTML again whenever it is handed a new object,
// even an equal one, and that would wipe the plan off the sheet.
const PLAN = { __html: html.plan }
const SCRIPT = { __html: html.script }

export function StageSheet({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const { chapter, pending } = useChapter()
  const { active: procrastinating } = useProcrastinate()
  const view = pageTypeOf(usePathname())
  const { phase, note } = useArrival()

  // Until the lamps are known, it is as dark as the script in the page found it.
  useEffect(() => {
    if (root.current?.hasAttribute('data-night')) lightStore.setDark(true)
  }, [])
  const dark = useSyncExternalStore(lightStore.subscribe, () => lightStore.get().dark, () => false)
  useEffect(() => {
    const stage = root.current
    const bar = document.querySelector('.site-topbar')
    const update = () => {
      const { dark } = lightStore.get()
      stage?.toggleAttribute('data-night', dark)
      bar?.toggleAttribute('data-night', dark && window.scrollY < (stage?.clientHeight ?? 0) - bar.clientHeight)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [dark, view])

  const atEntrance = chapter.id === entrance.id
  useEffect(() => {
    const stage = root.current
    // Asked for by the address, and here now. The first time round it is still
    // the place this page was made for.
    if (stage?.dataset.era === chapter.id) {
      stage.removeAttribute('data-era')
      stage.removeAttribute('data-era-page')
    }
    // Nothing on its way to wait for.
    if (!chapter.model) arrival.end()
  }, [chapter])

  return (
    <div ref={root} data-sheet="" className={`${styles.stage} ${styles.afterDark}`} suppressHydrationWarning>
      {children}
      {/* Hidden rather than removed: React does not have its contents, and it is
          wanted again if the room should fail to come back. */}
      <div
        data-plan=""
        aria-hidden
        className={styles.plan}
        hidden={!atEntrance || phase === 'done'}
        suppressHydrationWarning
        dangerouslySetInnerHTML={PLAN}
      />
      {phase === 'plan' && (
        <p role="status" className="sr-only">
          The 3D room is not shown ({note}). Everything else is on the page below.
        </p>
      )}
      {!pending && (!chapter.model || (!atEntrance && phase !== 'done')) && <Plot chapter={chapter} />}
      <DrawingSheet view={procrastinating ? 'procrastinate' : view} drawing={phase !== 'done'} note={note} />
      <script suppressHydrationWarning dangerouslySetInnerHTML={SCRIPT} />
    </div>
  )
}

/**
 * A place without a drawing yet: the plot it will stand on, staked out. For
 * Ankara that is all there is; other rooms take its place once they are loaded.
 */
function Plot({ chapter }: { chapter: Chapter }) {
  const [from, to] = chapter.period
  return (
    // Opaque while a room is on its way: its first frames have no light yet.
    <div className={styles.plot} data-covers={chapter.model ? '' : undefined}>
      <svg viewBox="0 0 600 300" aria-hidden>
        <path d="M108 128 366 40 516 164 232 278Z" className={styles.outline} />
        <path
          d="M98 128h20M108 118v20M356 40h20M366 30v20M506 164h20M516 154v20M222 278h20M232 268v20"
          className={styles.pegs}
        />
      </svg>
      {!chapter.model && (
        <p className={styles.caption}>
          <strong>{chapter.city}</strong>
          <span className="u-figures">
            {from}&ndash;{to ?? 'now'} · room not built yet
          </span>
        </p>
      )}
    </div>
  )
}
