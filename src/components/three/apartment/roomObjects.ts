import type * as THREE from 'three'
import type { Effect, Pane } from './effects'

/**
 * What the separate things in the room do when they are clicked.
 *
 * The model says which things exist: every node named `object_<id>` can be
 * registered here, and becomes clickable once it is.
 *
 *   registerRoomObject('kettle', {
 *     label: 'Kettle',
 *     onActivate: ({ pan, move }) => { play('moka', { pan }); move('simmer') },
 *   })
 *
 * An id with no node in the loaded room is simply never found, so handlers can
 * be registered before the thing has been modelled.
 */

export type Motion = 'hop' | 'shake' | 'simmer' | 'sway' | 'swing' | 'spin'

export type ObjectContext = {
  /** The model's node, at rest pose. Prefer move() to changing it. */
  node: THREE.Object3D
  /** Where it is on screen, -1 left to 1 right; made for play(). */
  pan: number
  /** Play a short movement. Does nothing with reduced motion. */
  move: (motion: Motion) => void
  /** Steam from its top or a warm glow, for a few seconds. Also not with reduced motion. */
  effect: (effect: Effect, pane?: Pane) => void
}

export type RoomObject = {
  /** Shown on hover. A function is asked each time, for things with a state. */
  label: string | (() => string)
  onActivate: (context: ObjectContext) => void
  /** Fetch sounds and so on, when a pointer arrives. */
  onApproach?: () => void
  /**
   * 0..1, read every frame while isActive() is true: how much the thing is
   * swelling with whatever it is playing.
   */
  pulse?: () => number
  isActive?: () => boolean
  /** Whether this is the chosen one of several, such as the tape in the boombox. */
  isOn?: () => boolean
  /** Tells when isActive() or isOn() may have changed, so that an idle room looks again. */
  subscribe?: (listener: () => void) => () => void
  /** What it swings from, in metres of the room, if not the top of itself. Ignored in rooms where that is not near it. */
  hangsFrom?: [x: number, y: number, z: number]
}

const registry = new Map<string, RoomObject>()

export function registerRoomObject(id: string, object: RoomObject) {
  registry.set(id, object)
  return () => {
    if (registry.get(id) === object) registry.delete(id)
  }
}

export const roomObjects = () => registry.values()
export const roomObject = (id: string) => registry.get(id)

export function labelOf(object: RoomObject) {
  return typeof object.label === 'function' ? object.label() : object.label
}
