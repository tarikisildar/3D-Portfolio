import { BLOOM, DOSE, HALFWAY, HOT, JUG, TOTAL, type Sim, type Stage, type Thing, type Verdict } from './sim'

/** Everything the game says. */

export const STEPS = ['Weigh', 'Grind', 'Heat', 'Fill', 'Filter', 'Bloom', 'Pour'] as const
const STEP_OF: Record<Stage, number> = {
  weigh: 0, load: 1, switch: 1, grind: 1, heat: 2, fill: 3, filter: 4, grounds: 4, bloom: 5, rest: 5, first: 6, second: 6, drain: 6, done: 6,
}
export const stepOf = (stage: Stage) => STEP_OF[stage]

/** The one thing to do now. */
export function lineFor(sim: Sim, touch: boolean): string {
  const press = touch ? 'Press and hold' : 'Hold'
  switch (sim.stage) {
    case 'weigh':
      if (sim.weight < DOSE - 0.8) return sim.weight < 1 ? `${press} the bag to tip out beans. ${DOSE} grams.` : `Up to ${DOSE} grams. Tap for a few at a time.`
      return sim.weight > DOSE + 2 ? 'That will be a strong one. Take the cup to the grinder.' : `${sim.weight < DOSE + 0.6 ? 'Close enough' : 'A little over'}. Take the cup to the grinder.`
    case 'load':
      return sim.carry > 0.02 ? 'In they go.' : 'Tip the cup into the grinder.'
    case 'switch':
      return 'Switch the kettle on. It can boil while you grind.'
    case 'grind':
      if (sim.ground > 0.85) return 'Nearly there. It is turning lighter.'
      if (sim.heating && sim.temperature >= HOT - 1.5) return `The water is at ${HOT}. Switch it off when you like.`
      return sim.ground > 0.4 ? 'About halfway.' : 'Turn the crank. Round and round.'
    case 'heat':
      return sim.temperature < HOT - 5 ? `Now wait for the water. Switch off at ${HOT} °C.` : sim.temperature < HOT - 0.5 ? `Get ready. Off at ${HOT} °C.` : 'Now. Switch the kettle off.'
    case 'fill':
      return sim.jug > 0 && sim.jug < JUG ? 'Keep going, up to the top.' : `${press} the kettle to fill the gooseneck.`
    case 'filter':
      return 'Put the paper filter in the V60.'
    case 'grounds':
      return 'Ground coffee into the filter.'
    case 'bloom':
      if (sim.water > BLOOM * 0.7 && !sim.isHeld('pour')) return 'And let it sit.'
      if (sim.water > BLOOM - 6) return 'Stop there.'
      return sim.water > 1 ? `Slowly outwards, in circles. Up to ${BLOOM} grams.` : `${press} to pour ${BLOOM} grams. Start in the middle.`
    case 'rest':
      return 'Let it sit for a bit. It blooms.'
    case 'first':
      if (sim.water > HALFWAY - 12) return 'Stop there for a moment.'
      if (sim.deep > 2.6) return 'Let it sink for a moment.'
      return sim.isHeld('pour') ? `Middle, then outwards. To about ${HALFWAY}.` : `First round, to about ${HALFWAY} grams.`
    case 'second':
      if (sim.water > TOTAL - 12) return 'That is all of it.'
      if (sim.deep > 2.6) return 'Let it sink for a moment.'
      return `Second round, up to ${TOTAL}. Same again.`
    case 'drain':
      return 'Now it only has to run through.'
    case 'done':
      return 'Coffee.'
  }
}

/** On the thing itself: what to do with it, in a word or two. Nothing while it is being done, or while there is waiting to do. */
export function tagFor(sim: Sim, thing: Thing, touch: boolean): string {
  if (sim.isHeld(thing)) return ''
  const hold = touch ? 'Press and hold' : 'Hold'
  const click = touch ? 'Tap' : 'Click'
  switch (thing) {
    case 'bag':
      return hold
    case 'crank':
      return 'Drag in circles'
    case 'kettle':
      if (sim.stage === 'fill') return hold
      return sim.stage === 'heat' && sim.temperature < HOT - 0.5 ? '' : click
    case 'pour': {
      const upTo = sim.stage === 'bloom' ? BLOOM - 6 : (sim.stage === 'first' ? HALFWAY : TOTAL) - 12
      return sim.water > upTo || sim.deep > 2.6 ? '' : `${hold} to pour`
    }
    default:
      return click
  }
}

/** What a screen reader hears for the thing itself, and how it is used by key. */
export const NAMES = {
  bag: 'Coffee bag. Hold Space to tip out beans',
  cup: 'Cup of beans. Tip it into the grinder',
  kettle: 'White kettle',
  crank: 'Crank of the grinder. Hold Space to turn it',
  paper: 'Paper filter. Put it in the V60',
  jar: 'Ground coffee. Tip it into the filter',
  pour: 'Gooseneck kettle. Hold Space to pour, steer with the arrow keys',
}

const PATTERN: Record<Verdict['pour'], string> = {
  even: 'The water went everywhere it should.',
  fair: 'Fairly even, with a spot or two that stayed out of it.',
  middle: 'Most of the water went down the middle.',
  edge: 'The middle stayed drier than the edge.',
  left: 'The left side got most of the water.',
  right: 'The right side got most of the water.',
  back: 'The far side got most of the water.',
  front: 'The near side got most of the water.',
}

/** One or two dry sentences about what really happened. */
export function remarks(v: Verdict): string[] {
  const lines: string[] = []
  if (v.total < TOTAL + 40 && v.bloom > TOTAL * 0.8) lines.push('All the water in one go. Bold.')
  else lines.push(PATTERN[v.pour])
  if (v.temperature < 88) lines.push(`${v.temperature} °C is tea weather. Still coffee, though.`)
  else if (v.dose > DOSE + 5) lines.push('You will be awake for a while.')
  else if (v.dose < DOSE - 5) lines.push('Light on the beans. It is a long, thin cup.')
  else if (v.bloom > BLOOM + 45 && v.bloom < TOTAL * 0.8) lines.push('A generous first pour.')
  else if (v.pour === 'even' && Math.abs(v.dose - DOSE) < 1 && Math.abs(v.temperature - HOT) < 2) lines.push('Nothing to add. Drink it while it is hot.')
  else lines.push('Good enough to drink, which is the point.')
  return lines
}

export const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
