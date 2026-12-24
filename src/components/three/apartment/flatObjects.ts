import { getPulse, isLoopOn, isMuted, onMutedChange, play, preload, startLoop, stopLoop } from '@/utils/roomAudio'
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
  // The cones stand still when there is nothing to hear.
  isActive: () => music.isOn() && !isMuted(),
  subscribe(listener) {
    const stops = [music.subscribe(listener), onMutedChange(listener)]
    return () => stops.forEach((stop) => stop())
  },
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
registerRoomObject('moka', {
  label: 'Moka pot',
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
