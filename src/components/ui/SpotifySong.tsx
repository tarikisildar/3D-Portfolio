'use client'
import { useEffect, useRef, useState } from 'react'
import { openPlayer, type Player, type PlayerNews } from '@/components/three/apartment/spotify'
import { isMuted, onMutedChange } from '@/utils/roomAudio'
import styles from './SpotifySong.module.css'

/**
 * A song in a post, from a `spotify:` line. Until its button is pressed it is
 * only our own card, and nothing is asked of Spotify by the visitor's browser.
 */
export function SpotifySong({ kind, id, title, caption }: { kind: string; id: string; title: string; caption?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [tries, setTries] = useState(0)
  const [news, setNews] = useState<PlayerNews | null>(null)
  const asked = tries > 0 && news !== 'lost'

  useEffect(() => {
    if (!tries || !host.current) return
    const player: Player = openPlayer(host.current, `spotify:${kind}:${id}`, (next) => {
      setNews(next)
      if (next === 'ready') player.play()
    })
    // The site's sound button is meant for this too.
    const unsubscribe = onMutedChange(() => {
      if (isMuted()) player.pause()
    })
    return () => {
      unsubscribe()
      player.close()
    }
  }, [tries, kind, id])

  return (
    <figure className={styles.song}>
      <div className={styles.place}>
        <div ref={host} className={styles.host} hidden={!asked} />
        {!asked && (
          <button
            type="button"
            className={styles.card}
            onClick={() => {
              setNews(null)
              setTries((n) => n + 1)
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.play}>
              <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
            </svg>
            <span className={styles.words}>
              <span className={styles.title}>
                <span className="sr-only">Play </span>
                {title}
              </span>
              <span className={styles.note}>
                {news === 'lost' ? 'Spotify did not answer. Press to try again.' : 'Plays from Spotify, which then sees your visit.'}
              </span>
            </span>
          </button>
        )}
        {asked && news === null && <p className={styles.wait}>Getting it from Spotify…</p>}
      </div>
      <figcaption>
        {caption && <span>{caption}</span>}
        <span role="status">{news === 'refused' && 'Press play in the player.'}</span>
        <a href={`https://open.spotify.com/${kind}/${id}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${title} on Spotify`}>
          Open on Spotify
        </a>
      </figcaption>
    </figure>
  )
}
