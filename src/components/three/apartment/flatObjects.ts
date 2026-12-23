import { getPulse, isLoopOn, play, preload, startLoop, stopLoop } from '@/utils/roomAudio'
import { registerRoomObject } from './roomObjects'

/** The things in the Nuremberg flat that do something. */

const musicListeners = new Set<() => void>()
export const music = {
  isOn: () => isLoopOn('boombox-loop'),
  subscribe(listener: () => void) {
    musicListeners.add(listener)
    return () => {
      musicListeners.delete(listener)
    }
  },
  toggle(pan = 0) {
    if (isLoopOn('boombox-loop')) {
      play('tape-stop', { pan })
      stopLoop('boombox-loop')
    } else {
      play('tape-play', { pan })
      startLoop('boombox-loop')
    }
    for (const listener of musicListeners) listener()
  },
  stop() {
    if (!isLoopOn('boombox-loop')) return
    stopLoop('boombox-loop')
    for (const listener of musicListeners) listener()
  },
}

registerRoomObject('boombox', {
  label: () => (music.isOn() ? 'Boombox: stop' : 'Boombox: play'),
  // Not the music itself: that is half a megabyte for passing by.
  onApproach: () => preload('tape-play'),
  onActivate: ({ pan, move }) => {
    music.toggle(pan)
    move('hop')
  },
  isActive: music.isOn,
  pulse: getPulse,
})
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
registerRoomObject('kettle', {
  label: 'Kettle',
  onApproach: () => preload('pour'),
  onActivate: ({ pan, move, effect }) => {
    play('pour', { pan })
    move('tilt')
    effect('steam')
  },
})
registerRoomObject('moka', {
  label: 'Moka pot',
  onActivate: ({ move, effect }) => {
    move('shake')
    effect('steam')
  },
})
registerRoomObject('grinder', { label: 'Coffee grinder', onActivate: ({ move }) => move('shake') })
registerRoomObject('washer', { label: 'Washing machine', onActivate: ({ move }) => move('spin') })
registerRoomObject('oven', { label: 'Oven', onActivate: ({ effect }) => effect('glow') })
