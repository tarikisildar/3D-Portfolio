import { useSyncExternalStore } from 'react'

/** What it is like outside in Nuremberg, from /api/weather. */
export type WeatherKind = 'clear' | 'cloud' | 'rain' | 'snow' | 'fog'
export type Weather = { kind: WeatherKind; temperature: number }

/** How long an answer is good for; the server keeps it as long. */
const FRESH = 15 * 60_000

let state: Weather | null = null
let asked = -Infinity
const listeners = new Set<() => void>()

const KINDS: readonly string[] = ['clear', 'cloud', 'rain', 'snow', 'fog'] satisfies WeatherKind[]
const isWeather = (value: unknown): value is Weather => {
  const { kind, temperature } = (value ?? {}) as Partial<Weather>
  return KINDS.includes(kind ?? '') && Number.isFinite(temperature)
}

export const weather = {
  /** Null while it is not known: then the sky is clear, and nothing is claimed. */
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  /** Ask again if the last answer is old. Never throws, and never matters much. */
  async refresh() {
    if (performance.now() - asked < FRESH) return
    asked = performance.now()
    const answer: unknown = await fetch('/api/weather')
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
    const next = isWeather(answer) ? answer : null
    if (next?.kind === state?.kind && next?.temperature === state?.temperature) return
    state = next
    for (const listener of listeners) listener()
  },
}

export const useWeather = () => useSyncExternalStore(weather.subscribe, weather.get, () => null)

/** How much of each thing is in the air, 0..1. */
export type Air = { cloud: number; rain: number; snow: number; fog: number }
export const AIR: Record<WeatherKind, Air> = {
  clear: { cloud: 0, rain: 0, snow: 0, fog: 0 },
  cloud: { cloud: 0.85, rain: 0, snow: 0, fog: 0 },
  rain: { cloud: 1, rain: 1, snow: 0, fog: 0.25 },
  snow: { cloud: 0.95, rain: 0, snow: 1, fog: 0.2 },
  fog: { cloud: 0.8, rain: 0, snow: 0, fog: 1 },
}
