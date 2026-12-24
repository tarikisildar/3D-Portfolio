import { play, preload, startLoop, stopLoop, type LoopName } from '@/utils/roomAudio'
import type { Sim } from './sim'

/** What the coffee things sound like. All through roomAudio, which knows about the mute. */

const LOOPS: LoopName[] = ['brew-grind', 'brew-water', 'brew-boil']

export class Sounds {
  private levels = new Map<LoopName, number>()
  private lastBean = 0

  /** In answer to the click that starts the game: from here on, only the levels change. */
  begin() {
    for (const name of LOOPS) {
      this.levels.set(name, 0)
      void startLoop(name, { gain: 0 })
    }
    preload('brew-bean', 'brew-drip', 'brew-set', 'brew-paper', 'lamp-rocker-on', 'lamp-rocker-off')
  }

  step(sim: Sim, now: number) {
    for (const what of sim.happened) {
      if (what === 'bean' || what === 'beans') {
        if (now - this.lastBean < 0.035) continue
        this.lastBean = now
        play('brew-bean', { gain: 0.45 + 0.4 * Math.random(), pan: (Math.random() - 0.5) * 0.3 })
      } else if (what === 'on') play('lamp-rocker-on')
      else if (what === 'off' || what === 'boiled') play('lamp-rocker-off')
      else if (what === 'set' || what === 'tare') play('brew-set')
      else if (what === 'paper') play('brew-paper')
      else if (what === 'grounds') play('brew-paper', { gain: 0.6 })
      else if (what === 'drip') play('brew-drip', { gain: 0.5 + 0.4 * Math.random() })
      else if (what === 'done') play('brew-set', { gain: 0.7 })
    }
    sim.happened.length = 0
    this.level('brew-grind', sim.stage === 'grind' ? Math.min(1, sim.spin / 7) : 0)
    this.level('brew-water', sim.stage === 'fill' && sim.lean > 0.6 && sim.jug < 600 ? 1 : Math.min(0.8, sim.landing / 22))
    this.level('brew-boil', sim.heating ? Math.max(0, (sim.temperature - 45) / 55) ** 1.5 : 0)
  }

  /** The gain glides over 0.3 s, so it is only touched for a difference one can hear. */
  private level(name: LoopName, to: number) {
    const was = this.levels.get(name) ?? 0
    if (Math.abs(to - was) < 0.08 && !(to === 0 && was > 0)) return
    this.levels.set(name, to)
    void startLoop(name, { gain: to })
  }

  end() {
    for (const name of LOOPS) stopLoop(name)
  }
}
