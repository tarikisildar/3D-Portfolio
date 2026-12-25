/**
 * Spotify's own embedded player, through its iFrame API:
 * https://developer.spotify.com/documentation/embeds/references/iframe-api
 *
 * Nothing here runs, and nothing is asked of Spotify, before openPlayer() is
 * called, which happens when a visitor has picked a tape, or pressed play on a
 * song in a post. The player is shown
 * as it comes: not covered, cropped or restyled, as Spotify's terms ask.
 */

/** The narrowest at which its compact form still shows the whole play button is 296 pixels. */
export const PLAYER_HEIGHT = 80

const SCRIPT = 'https://open.spotify.com/embed/iframe-api/v1'
/** Milliseconds to wait for the script and the player: the API reports no errors. */
const PATIENCE = 12_000
/** And for the music, once asked for; it usually takes two to four seconds. */
const STARTING = 9000
/** How long a pause may take to arrive, while old news of playing still comes in. */
const SETTLING = 1500

type Update = { isPaused: boolean; isBuffering: boolean; duration: number; position: number }
type Controller = {
  play: () => void
  resume: () => void
  pause: () => void
  destroy: () => void
  addListener(event: 'ready', listener: () => void): void
  addListener(event: 'playback_update', listener: (e: { data: Update }) => void): void
}
type Api = {
  createController(
    element: HTMLElement,
    options: { uri: string; width: string | number; height: string | number },
    callback: (controller: Controller) => void
  ): void
}
declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: Api) => void
  }
}

let api: Promise<Api> | null = null

function loadApi() {
  api ??= new Promise<Api>((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      script.remove()
      // The next try starts over.
      api = null
      reject(new Error('Spotify is out of reach'))
    }
    const timer = window.setTimeout(fail, PATIENCE)
    window.onSpotifyIframeApiReady = (loaded) => {
      window.clearTimeout(timer)
      resolve(loaded)
    }
    script.onerror = fail
    script.async = true
    script.src = SCRIPT
    document.head.append(script)
  })
  return api
}

/**
 * playing, paused: whoever did it, here or inside the player.
 * refused: asked to play, but the browser wants a click in the player first.
 * lost: it did not come.
 */
export type PlayerNews = 'ready' | 'playing' | 'paused' | 'refused' | 'lost'
export type Player = { play: () => void; pause: () => void; close: () => void }

/** Everything that can be heard, by what silences it: one at a time. */
const heard = new Set<() => void>()

/** Lets others silence this. Returns how to say that it has started, and how to leave. */
export function takeTurns(silence: () => void) {
  heard.add(silence)
  return {
    started() {
      for (const other of heard) if (other !== silence) other()
    },
    leave() {
      heard.delete(silence)
    },
  }
}

/** Puts a player for `uri` into `host`, and tells what becomes of it. */
export function openPlayer(host: HTMLElement, uri: string, tell: (news: PlayerNews) => void): Player {
  let controller: Controller | null = null
  let closed = false
  let ready = false
  let begun = false
  let sounding = false
  /** What it was last asked to do, until it has done it. */
  let asked: 'play' | 'pause' | null = null
  let timer = 0
  const after = (ms: number, then: () => void) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(then, ms)
  }
  const say = (news: PlayerNews) => {
    if (!closed) tell(news)
  }

  const onUpdate = ({ data }: { data: Update }) => {
    // Before there is a track it claims to be playing one.
    if (!data.duration || closed) return
    if (data.isPaused) {
      const refused = asked === 'play'
      window.clearTimeout(timer)
      asked = null
      sounding = false
      say(refused ? 'refused' : 'paused')
    } else if (data.position > 0 && asked !== 'pause') {
      if (asked) window.clearTimeout(timer)
      asked = null
      begun = true
      if (!sounding) turns.started()
      sounding = true
      say('playing')
    }
  }

  const pause = () => {
    if (!controller || !ready) return
    asked = 'pause'
    controller.pause()
    after(SETTLING, () => {
      asked = null
    })
  }
  const turns = takeTurns(() => {
    if (sounding || asked === 'play') pause()
  })

  after(PATIENCE, () => say('lost'))
  loadApi().then(
    (api) => {
      if (closed) return
      // The API puts its frame in the place of the element it is given.
      const place = document.createElement('div')
      host.replaceChildren(place)
      api.createController(place, { uri, width: '100%', height: PLAYER_HEIGHT }, (created) => {
        if (closed) return created.destroy()
        controller = created
        created.addListener('playback_update', onUpdate)
        created.addListener('ready', () => {
          if (ready) return
          ready = true
          window.clearTimeout(timer)
          say('ready')
        })
      })
    },
    () => say('lost')
  )

  return {
    play() {
      if (!controller || !ready) return
      asked = 'play'
      // play() would start the track over.
      if (begun) controller.resume()
      else controller.play()
      after(STARTING, () => {
        asked = null
        say('refused')
      })
    },
    pause,
    close() {
      closed = true
      turns.leave()
      window.clearTimeout(timer)
      controller?.destroy()
      host.replaceChildren()
    },
  }
}
