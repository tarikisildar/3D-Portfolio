'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { TapeId } from '@/data/chapters'
import { isMuted, onMutedChange, preload, setMuted } from '@/utils/roomAudio'
import { music, TAPES, type Deck } from './flatObjects'
import styles from './Cassettes.module.css'

/**
 * The tapes beside the boombox, as a rack in the flat's sheet: press one to
 * put it in, press it again to stop.
 *
 * The albums are played by Spotify's own player, which appears here once one
 * has been picked and not before: until then Spotify knows nothing of the
 * visit, and the rack says that this is about to change. `rack` false leaves
 * just that player, for when the sheet is folded or shows something else.
 *
 * A phone's stage is too low for both the room and a player, so there it has a
 * bar of its own on the page; see PlayerBar.
 */

const useDeck = () => useSyncExternalStore(music.subscribe, music.get, music.get)
const useMuted = () => useSyncExternalStore(onMutedChange, isMuted, () => false)

/** Whether there is a player that has to stay in sight. */
export const usePlayer = () => useSyncExternalStore(music.subscribe, hasPlayer, () => false)
const hasPlayer = () => Boolean(TAPES[music.get().tape].spotify)
/** Goes up whenever a tape was picked in the room rather than here. */
export const usePicked = () => useSyncExternalStore(music.subscribe, () => music.get().picked, () => 0)

const small = () => preload('tape-stop', 'tape-open', 'tape-shut', 'tape-play')

type Props = {
  tapes: TapeId[]
  rack: boolean
  /** The player is somewhere else: in the bar. */
  apart?: boolean
  /** Another album was put in, here in the rack. */
  onAlbum?: () => void
}

export function Cassettes({ tapes, rack, apart = false, onAlbum }: Props) {
  const deck = useDeck()
  const muted = useMuted()
  const { spotify } = TAPES[deck.tape]
  if (!rack && !spotify) return null
  return (
    <div className={styles.rack} data-player={(spotify && !apart) || undefined}>
      <div className={styles.inner}>
        {rack && (
          <div className={styles.tapes} role="group" aria-label="Cassettes for the boombox">
            {tapes.map((id) => {
              const inside = deck.tape === id
              const { artist, album } = TAPES[id]
              return (
                <button
                  key={id}
                  type="button"
                  className={styles.tape}
                  aria-pressed={inside && deck.on}
                  aria-label={album ? `${artist}, ${album}` : artist}
                  data-in={inside || undefined}
                  // With the sound off the mixtape stands still.
                  data-turning={(inside && deck.on && (Boolean(spotify) || !muted)) || undefined}
                  onClick={() => {
                    music.choose(id)
                    if (!inside && TAPES[id].spotify) onAlbum?.()
                  }}
                  onPointerEnter={small}
                  onFocus={small}
                >
                  <Cassette id={id} />
                  <span aria-hidden>{artist.split(' ').at(-1)}</span>
                </button>
              )
            })}
          </div>
        )}
        {spotify && !apart && deck.trouble !== 'lost' && <Seat key={deck.tries} />}
        <div className={styles.about}>
          {!spotify ? (
            <MixtapeNote deck={deck} muted={muted} brief={apart} />
          ) : apart ? (
            <>
              <p className={styles.note}>{previews()}</p>
              <AlbumLink tape={deck.tape} />
            </>
          ) : (
            <AlbumNote deck={deck} />
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Spotify's player on phones: a bar on the page, above the site's own, as music
 * players have it. The whole room stays in view and in reach, and so does the
 * player when somebody reads on.
 */
export function PlayerBar() {
  const deck = useDeck()
  const bar = useRef<HTMLElement>(null)
  const shown = Boolean(TAPES[deck.tape].spotify)
  // The end of the page has to come out from under it.
  useEffect(() => {
    const element = bar.current
    if (!element) return
    const root = document.documentElement
    const observer = new ResizeObserver(() => root.style.setProperty('--player-h', `${element.offsetHeight}px`))
    observer.observe(element)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--player-h')
    }
  }, [shown])
  if (!shown) return null
  return createPortal(
    <section ref={bar} className={styles.bar} aria-label="Music in the flat">
      {deck.trouble && (
        <div className={styles.about}>
          <AlbumNote deck={deck} ejects={false} />
        </div>
      )}
      <div className={styles.row}>
        {deck.trouble !== 'lost' && <Seat key={deck.tries} />}
        <button type="button" className={styles.eject} onClick={() => music.eject()} aria-label="Eject the cassette">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden fill="currentColor">
            <path d="M8 2l6 7.5H2zM2 11.5h12v2H2z" />
          </svg>
          <span aria-hidden>Eject</span>
        </button>
      </div>
    </section>,
    document.body
  )
}

/** Where Spotify's player sits. What is in here is Spotify's, not React's. */
function Seat() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => music.seat(host.current!), [])
  return <div ref={host} className={styles.player} />
}

/** `brief` where every line hides a piece of the room. */
function MixtapeNote({ deck, muted, brief }: { deck: Deck; muted: boolean; brief: boolean }) {
  useEffect(() => music.tell(), [])
  return (
    <>
      <div>
        {!brief && <p className={styles.title}>Mixtape</p>}
        <p className={styles.note} aria-live="polite">
          {deck.trouble ? 'This tape did not load. Try it again.' : !brief && 'An original tune, made for this flat.'}
        </p>
        <p className={styles.note}>{brief ? 'The albums' : 'The others'} play from Spotify, which then sees your visit.</p>
      </div>
      {deck.on && muted && (
        <button type="button" className={styles.link} onClick={() => setMuted(false)}>
          Sound is off: turn it on
        </button>
      )}
    </>
  )
}

/**
 * Whole songs are for those who are logged in, but never on a phone or in
 * Safari: the player goes by the browser's name there, whoever is listening.
 */
function previews() {
  const { userAgent } = navigator
  if (/Mobi|Android/i.test(userAgent)) return 'On phones Spotify only plays previews here.'
  if (/Safari/.test(userAgent) && !/Chrom|Edg/.test(userAgent)) return 'In Safari Spotify only plays previews here.'
  return 'Previews here, maybe more with a Spotify login.'
}

function AlbumLink({ tape }: { tape: TapeId }) {
  const { artist, spotify } = TAPES[tape]
  return (
    <a
      className={styles.link}
      href={`https://open.spotify.com/album/${spotify}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open the ${artist} album on Spotify`}
    >
      Open the album
    </a>
  )
}

function AlbumNote({ deck: { tape, trouble }, ejects = true }: { deck: Deck; ejects?: boolean }) {
  return (
    <>
      <p className={styles.note} aria-live="polite">
        {trouble === 'lost'
          ? 'Spotify’s player did not come.'
          : trouble === 'refused'
            ? 'Press play in the player.'
            : trouble === 'muted'
              ? 'Sound is off.'
              : previews()}
      </p>
      {trouble === 'lost' && <AlbumLink tape={tape} />}
      {trouble === 'muted' && (
        <button
          type="button"
          className={styles.link}
          onClick={() => {
            setMuted(false)
            music.toggle()
          }}
        >
          Turn it on
        </button>
      )}
      {ejects && (
        <button type="button" className={styles.link} onClick={() => music.eject()}>
          Eject
        </button>
      )}
    </>
  )
}

/** A cassette as one would draw it on a plan: the shell in ink, the card in its colours. */
function Cassette({ id }: { id: TapeId }) {
  return (
    <svg viewBox="0 0 60 38" aria-hidden className={styles.cassette}>
      <rect x="0.75" y="0.75" width="58.5" height="36.5" rx="2.5" className={styles.shell} />
      <svg x="4" y="4" width="52" height="24" viewBox="0 0 52 24">
        {CARDS[id]}
      </svg>
      <rect x="13" y="11" width="34" height="12" rx="6" className={styles.window} />
      <Reel x={19.5} />
      <Reel x={40.5} />
      <path d="M15 37L17 31H43L45 37" className={styles.foot} />
    </svg>
  )
}

const Reel = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 17)`}>
    <g className={styles.reel}>
      <circle r="4.1" />
      <path d="M0 -4.1V-1.9M3.55 2.05L1.65 0.95M-3.55 2.05L-1.65 0.95" />
    </g>
  </g>
)

/** The colours of the cards in the room and one plain figure each; not the covers. */
const CARDS: Record<TapeId, React.ReactNode> = {
  mixtape: (
    <>
      <path d="M0 0H52V24H0Z" fill="#f5efe4" />
      <path d="M0 19.5H52V24H0Z" fill="#c8281e" />
      <path d="M3 4H49M3 7H36" stroke="#565b61" strokeWidth="0.8" />
    </>
  ),
  joel: (
    <>
      <path d="M0 0H52V24H0Z" fill="#d9472b" />
      <path d="M0 15Q7 11 14 14.5T28 14T42 14.5T52 12.5V24H0Z" fill="#241f27" />
      <path d="M0 20Q8 17 16 19.5T34 19T52 18.5" fill="none" stroke="#5a505c" strokeWidth="0.9" />
    </>
  ),
  supertramp: (
    <>
      <path d="M0 0H52V24H0Z" fill="#fbf9f2" />
      {['#d8432f', '#e08a2c', '#2f7a58', '#2f5ea8', '#a7407c'].map((colour, i) => (
        <circle key={colour} cx="26" cy="25" r={23.5 - i * 2.4} fill="none" stroke={colour} strokeWidth="2" />
      ))}
    </>
  ),
  chapman: (
    <>
      <path d="M0 0H52V24H0Z" fill="#b9643f" />
      <circle cx="26" cy="13" r="11.5" fill="#1c1513" stroke="#e08a5c" strokeWidth="1" />
      <path d="M0 9.5H52M0 13H52M0 16.5H52" stroke="#e8c09c" strokeWidth="0.5" />
      <path d="M0 20.5H52V24H0Z" fill="#1c1513" />
    </>
  ),
  sting: (
    <>
      <path d="M0 0H52V24H0Z" fill="#141416" />
      <path d="M48.6 2A3.7 3.7 0 1 0 50.6 7.4A3.9 3.9 0 0 1 48.6 2Z" fill="#efe9dc" />
      <path d="M3 21.5H22" stroke="#8d897f" strokeWidth="0.7" />
    </>
  ),
}
