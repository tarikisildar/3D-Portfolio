import { NextResponse } from 'next/server'
import type { Weather, WeatherKind } from '@/components/three/apartment/weather'

/**
 * The weather over the centre of Nuremberg, for the flat's windows.
 *
 * Asked for from here and not from the browser, so the weather service
 * (Open-Meteo, no key) never hears of a visitor. It gets the coordinates of the
 * old town and nothing else, at most about four times an hour.
 *
 * Without an answer this returns null, and the windows show a clear sky.
 */
const SOURCE =
  'https://api.open-meteo.com/v1/forecast?latitude=49.45&longitude=11.08&current=temperature_2m,weather_code'
const KEEP_SECONDS = 15 * 60

/** WMO weather codes, as Open-Meteo reports them. */
function kindOf(code: number): WeatherKind {
  if (code === 45 || code === 48) return 'fog'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 51) return 'rain'
  return code >= 3 ? 'cloud' : 'clear'
}

async function current(): Promise<Weather | null> {
  try {
    const response = await fetch(SOURCE, {
      next: { revalidate: KEEP_SECONDS },
      signal: AbortSignal.timeout(2000),
    })
    if (!response.ok) return null
    const { temperature_2m: temperature, weather_code: code } = (await response.json()).current ?? {}
    if (typeof temperature !== 'number' || typeof code !== 'number') return null
    return { kind: kindOf(code), temperature: Math.round(temperature) }
  } catch {
    return null
  }
}

export async function GET() {
  const weather = await current()
  return NextResponse.json(weather, {
    headers: {
      'Cache-Control': weather ? `public, max-age=300, s-maxage=${KEEP_SECONDS}` : 'no-store',
    },
  })
}
