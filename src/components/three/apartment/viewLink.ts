import { isLampOn, lightStore, minutesIn } from './lightStore'
import { tour, type Place } from './tour'
import { walker } from '../walk/walker'

/**
 * A link to what is on the stage right now: where one stands, the time of day,
 * and which lamps are on. `?stop=kitchen&time=1830&lamps=arc,kitchen`, or
 * `?at=-2.4,0.35,120` for a place without a name, with the heading in degrees.
 *
 * Read once, in the browser, when the first room of a visit opens. Whatever
 * makes no sense is left out; anybody can type into an address.
 */
export function linkToView() {
  const url = new URL(window.location.href)
  const state = lightStore.get()
  const { stop, inside } = tour.get()
  const minutes = Math.round(minutesIn(state)) % 1440
  const lit = state.lamps.filter(({ id }) => isLampOn(state, id)).map(({ id }) => id)

  if (stop) url.searchParams.set('stop', stop)
  else url.searchParams.delete('stop')
  url.searchParams.delete('at')
  if (inside && !stop) {
    const { x, z, heading } = walker.where()
    const degrees = Math.round((heading * 180) / Math.PI)
    url.searchParams.set('at', `${x.toFixed(2)},${z.toFixed(2)},${((degrees % 360) + 360) % 360}`)
  }
  url.searchParams.set('time', `${Math.floor(minutes / 60)}`.padStart(2, '0') + `${minutes % 60}`.padStart(2, '0'))
  url.searchParams.set('lamps', lit.join(',') || 'none')
  // A comma is allowed in there and reads better.
  return url.toString().replace(/%2C/g, ',')
}

let opened = false
/** Call once the room's lamps are known. */
export function openLinkedView() {
  if (opened) return
  opened = true
  const params = new URLSearchParams(window.location.search)
  const [, hours, minutes] = /^([01]\d|2[0-3])([0-5]\d)$/.exec(params.get('time') ?? '') ?? []
  const lamps = params.get('lamps')
  const lit = lamps && /^[a-z0-9_,-]{1,200}$/i.test(lamps) ? lamps.split(',') : null
  lightStore.restore(hours ? Number(hours) * 60 + Number(minutes) : null, lit)
  tour.ask(params.get('stop') ?? placeIn(params.get('at')))
}

function placeIn(text: string | null): Place | null {
  const [, x, z, heading] = /^(-?\d{1,2}(?:\.\d{1,3})?),(-?\d{1,2}(?:\.\d{1,3})?),(\d{1,3})$/.exec(text ?? '') ?? []
  return heading ? { x: Number(x), z: Number(z), heading: Number(heading) } : null
}
