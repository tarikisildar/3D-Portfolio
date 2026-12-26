import type { TapeId } from '@/data/chapters'
import { getPulse, isMuted, onMutedChange, play, preload, startLoop, stopLoop } from '@/utils/roomAudio'
import { registerRoomObject } from './roomObjects'
import { openPlayer, takeTurns, type Player, type PlayerNews } from './spotify'

/** The things in the Nuremberg flat that do something. */

type Tape = {
  /** What the panel and the label in the room call it. */
  artist: string
  album?: string
  /** The album on Spotify, which is what plays it. The mixtape is our own. */
  spotify?: string
}

/**
 * The owner's cassettes by the boombox. The four albums are played by Spotify's
 * own player, in the panel; the mixtape was written for this site, see
 * scripts/make-sounds.mjs.
 */
export const TAPES: Record<TapeId, Tape> = {
  mixtape: { artist: 'Mixtape' },
  joel: { artist: 'Billy Joel', album: 'Storm Front', spotify: '1Vw2uoVkLAJFVViJ1QyK1D' },
  supertramp: { artist: 'Supertramp', album: 'The Very Best Of', spotify: '3kv1eLaL0W9Uci9mZGryzS' },
  chapman: { artist: 'Tracy Chapman', album: 'Tracy Chapman', spotify: '6hmmX5UP4rIvOpGSaPerV8' },
  sting: { artist: 'Sting', album: '...Nothing Like the Sun', spotify: '3mVCQqgwEvwD7lHy9KHi7R' },
}

export type Deck = {
  tape: TapeId
  on: boolean
  /**
   * lost: what plays it could not be had. refused: the browser wants a click in
   * the player first. muted: the site's sound is off, so it was not started.
   */
  trouble: 'lost' | 'refused' | 'muted' | null
  /** Counts the attempts at an album, as each takes a new player. */
  tries: number
  /** Counts the times a tape was picked in the room, for the panel to open at the tapes. */
  picked: number
}

/** What a boombox is found with. */
const EMPTY_HANDED = { tape: 'mixtape', on: false, trouble: null } as const

/** Milliseconds from the stop button to the lid, and from there to play. */
const LID = 180
const SWAP = 880
/** Longest wait for the door, should the room not be drawn meanwhile. */
const SLOW = 4500

let deck: Deck = { ...EMPTY_HANDED, tries: 0, picked: 0 }
/** The hands changing the tape. */
let steps: number[] = []
/** The boombox in the room, whose door has to shut first; see tapeDeck.ts. */
let hands: { isAtWork: () => boolean } | null = null
/** Where the press on the play button will be heard from, once that has happened. */
let waiting: number | null = null
/** Spotify's, while there is an album in the boombox and a panel to show it. */
let player: Player | null = null
let playerReady = false
const musicListeners = new Set<() => void>()

function turn(next: Partial<Deck>) {
  deck = { ...deck, trouble: null, ...next }
  for (const listener of musicListeners) listener()
}

function handsOff() {
  for (const step of steps) window.clearTimeout(step)
  steps = []
  waiting = null
}

/** The visitor has seen, in the panel, that the albums come from Spotify. */
let told = false

const isAlbum = () => Boolean(TAPES[deck.tape].spotify)

/** Songs in blog posts and the mixtape silence each other; for an album its player sees to that. */
const turns = takeTurns(() => {
  if (deck.on && !isAlbum()) music.stop()
})

/** The play button goes down. */
function press(pan: number) {
  steps = []
  play('tape-play', { pan })
  if (isAlbum()) {
    // Otherwise it starts as soon as it has loaded; see seat().
    if (playerReady) player?.play()
    // The panel takes a moment to make room for it; without a panel there is none.
    else steps = [window.setTimeout(() => {
      steps = []
      if (!player && deck.on) turn({ on: false, trouble: 'lost' })
      else if (playerReady && deck.on) player?.play()
    }, 200)]
    return
  }
  void startLoop('boombox-loop').then((ok) => {
    if (!deck.on || isAlbum()) return
    if (ok) turns.started()
    else turn({ on: false, trouble: 'lost' })
  })
}

function hear(news: PlayerNews) {
  if (news === 'ready') {
    playerReady = true
    // Unless the hands are still busy, or somebody has stopped it since.
    if (deck.on && !steps.length) player?.play()
  } else if (news === 'playing') {
    if (!deck.on || deck.trouble) turn({ on: true })
  } else if (news === 'paused') {
    if (deck.on) turn({ on: false })
  } else {
    handsOff()
    turn({ on: false, trouble: news })
  }
}

/** Which tape is in the boombox and whether it plays: the only place that knows. */
export const music = {
  get: () => deck,
  isOn: () => deck.on,
  /** Whether there is something to hear; the site's mute does not reach Spotify. */
  isHeard: () => deck.on && (isAlbum() || !isMuted()),
  subscribe(listener: () => void) {
    musicListeners.add(listener)
    return () => {
      musicListeners.delete(listener)
    }
  },
  /** Play or stop whatever is in it. */
  toggle(pan = 0) {
    if (deck.on) {
      play('tape-stop', { pan })
      music.stop()
    } else if (isAlbum() && isMuted()) {
      turn({ trouble: 'muted' })
    } else {
      turn({ on: true, tries: deck.trouble === 'lost' ? deck.tries + 1 : deck.tries })
      press(pan)
    }
  },
  /** Put a tape in and play it; the one that is playing stops. */
  choose(tape: TapeId, pan = 0) {
    if (tape === deck.tape) return music.toggle(pan)
    const lid = deck.on ? LID : 0
    if (deck.on) play('tape-stop', { pan })
    music.stop()
    const seen = hands?.isAtWork()
    turn({ tape, on: true, tries: deck.tries + 1 })
    if (isAlbum() && isMuted()) return turn({ on: false, trouble: 'muted' })
    // The hands are slower than most downloads.
    preload('tape-play', ...(isAlbum() ? [] : (['boombox-loop'] as const)))
    if (seen) {
      waiting = pan
      steps = [window.setTimeout(() => music.seated(true), SLOW)]
      return
    }
    steps = [
      window.setTimeout(() => play('tape-swap', { pan }), lid),
      window.setTimeout(() => press(pan), lid + SWAP),
    ]
  },
  /** Somebody else shows the tapes being changed, and calls seated() when it is done. */
  handTo(deck: { isAtWork: () => boolean }) {
    hands = deck
    return () => {
      if (hands === deck) hands = null
    }
  },
  /** The tape is in and the door is shut. */
  seated(late = false) {
    if (waiting === null) return
    const pan = waiting
    handsOff()
    if (deck.on || late) press(pan)
  },
  /** The same from the room, where the player may not be in sight yet. */
  pick(tape: TapeId, pan = 0) {
    // Under a mouse the label says where it plays from. A finger gets no label,
    // so the first tap only opens the panel, which does.
    const labelled = window.matchMedia('(hover: hover)').matches
    if (TAPES[tape].spotify && !told && !labelled) return turn({ on: deck.on, picked: deck.picked + 1 })
    music.choose(tape, pan)
    if (deck.on || deck.trouble) turn({ trouble: deck.trouble, picked: deck.picked + 1 })
  },
  /** The panel has said where the albums come from. */
  tell() {
    told = true
  },
  stop() {
    handsOff()
    if (!deck.on) return
    if (isAlbum()) player?.pause()
    else stopLoop('boombox-loop')
    turn({ on: false })
  },
  /** Take the album out again. */
  eject(pan = 0) {
    play('tape-stop', { pan })
    music.reset()
  },
  /** Leaving the flat: the next one has its own boombox. */
  reset() {
    music.stop()
    turn(EMPTY_HANDED)
  },
  /**
   * The panel's place for Spotify's player, while an album is in. An album does
   * not outlast it, because the player has to be in sight.
   */
  seat(host: HTMLElement) {
    const { spotify } = TAPES[deck.tape]
    if (!spotify) return
    playerReady = false
    const mine = openPlayer(host, `spotify:album:${spotify}`, hear)
    player = mine
    return () => {
      mine.close()
      if (player === mine) player = null
      // Unless another one takes its place at once, or it never came.
      window.setTimeout(() => {
        if (!player && isAlbum() && deck.trouble !== 'lost') music.reset()
      })
    }
  },
}

// Turning the sound off is meant for Spotify too.
onMutedChange(() => {
  if (isMuted() && isAlbum() && deck.on) {
    music.stop()
    turn({ trouble: 'muted' })
  } else if (!isMuted() && deck.trouble === 'muted') turn({})
})

registerRoomObject('boombox', {
  label: () => (music.isOn() ? 'Boombox: stop' : 'Boombox: play'),
  // Not the music itself: that is half a megabyte for passing by.
  onApproach: () => preload('tape-play'),
  onActivate: ({ pan, move }) => {
    music.toggle(pan)
    move('hop')
  },
  // The cones stand still when there is nothing to hear.
  isActive: music.isHeard,
  subscribe(listener) {
    const stops = [music.subscribe(listener), onMutedChange(listener)]
    return () => stops.forEach((stop) => stop())
  },
  // Spotify's sound cannot be listened in on, so for an album they just breathe.
  pulse: () => (isAlbum() ? 0.4 + 0.3 * Math.sin(performance.now() / 260) : getPulse()),
})
for (const [id, { artist, album, spotify }] of Object.entries(TAPES) as [TapeId, Tape][]) {
  registerRoomObject(`tape_${id}`, {
    label: spotify ? `${artist}: ${album}, on Spotify` : artist,
    onApproach: () => preload('tape-stop', 'tape-open', 'tape-shut', 'tape-play'),
    onActivate: ({ pan, move }) => {
      music.pick(id, pan)
      // Still in its case: a finger has only asked what this is.
      if (music.get().tape !== id) move('hop')
    },
    isOn: () => music.get().tape === id,
    subscribe: music.subscribe,
  })
}
registerRoomObject('monkey', {
  label: 'Monkey',
  // By its feet, from a post of the shelf.
  hangsFrom: [-4.98, 0.8, -2.74],
  onApproach: () => preload('plush'),
  onActivate: ({ pan, move }) => {
    play('plush', { pan })
    move('swing')
  },
})
registerRoomObject('medals', {
  label: 'Medals',
  onApproach: () => preload('medal'),
  onActivate: ({ pan, move }) => {
    play('medal', { pan })
    move('sway')
  },
})
// Neither leaves its place: the light under them was baked with them standing there.
registerRoomObject('kettle', {
  label: 'Kettle',
  onApproach: () => preload('moka'),
  onActivate: ({ pan, move, effect }) => {
    play('moka', { pan, gain: 0.7 })
    move('simmer')
    effect('steam')
  },
})
// Two pots, water below and tea above; the model and the sound only have the short name.
registerRoomObject('moka', {
  label: 'Çaydanlık',
  onApproach: () => preload('moka'),
  onActivate: ({ pan, move, effect }) => {
    play('moka', { pan })
    move('simmer')
    effect('steam')
  },
})
registerRoomObject('grinder', {
  label: 'Coffee grinder',
  onApproach: () => preload('grinder'),
  onActivate: ({ pan, move }) => {
    play('grinder', { pan })
    move('shake')
  },
})
registerRoomObject('washer', {
  label: 'Washing machine',
  onApproach: () => preload('washer'),
  onActivate: ({ pan, move }) => {
    play('washer', { pan })
    move('spin')
  },
})
registerRoomObject('oven', {
  label: 'Oven',
  onApproach: () => preload('oven'),
  onActivate: ({ pan, effect }) => {
    play('oven', { pan })
    // The glass, which lies behind the handle and the knobs.
    effect('glow', { sides: 0.0625, bottom: 0.2625, top: 0.6295, back: 0.055 })
  },
})
