import type { EngineInterface } from 'claude-code'

import type { Falling, Report } from '../types'

// The weather where the person is. Asked for only while they have chosen to
// match it: their internet address reaches GeoJS, and the rough place it
// answers with, to about ten kilometers, reaches Open-Meteo. Nothing else does.

const MINUTE = 60_000
/** How old a report may be before another is asked for, and before it is no longer believed. */
export const FRESH = 30 * MINUTE
export const STALE = 180 * MINUTE
/** How long a place is kept before it is looked up again, for a computer that travels. */
const SETTLED = 360 * MINUTE

/** From the World Meteorological Organization's codes, as Open-Meteo gives them. */
function falling(code: number): Falling {
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'

  return (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95 ? 'rain' : 'none'
}

async function ask(answer: Promise<{ ok: boolean; status: number; text: string }>): Promise<Record<string, any>> {
  const { ok, status, text } = await answer

  if (!ok) throw new Error(`The weather lookup answered ${status}.`)

  return JSON.parse(text)
}

async function findPlace($: EngineInterface, now: number): Promise<Report['place']> {
  const found = await ask($.http.fetch('https://get.geojs.io/v1/ip/geo.json', { timeoutMs: 15_000 }))
  const [latitude, longitude] = [Number(found.latitude), Number(found.longitude)]

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error('This internet address has no known place.')
  const name = [found.city, found.country].find(text => typeof text === 'string' && text !== '') ?? 'Your area'

  // One decimal: enough for weather, and no closer to the person than that.
  return { name: name.slice(0, 60), latitude: latitude.toFixed(1), longitude: longitude.toFixed(1), at: now }
}

/** A new report, for the place of `last` when that is recent. */
export async function lookUp($: EngineInterface, last: Report | undefined, now: number): Promise<Report> {
  const place = last !== undefined && now - last.place.at < SETTLED ? last.place : await findPlace($, now)
  const { current, daily, utc_offset_seconds: offset } = await ask(
    $.http.fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=weather_code&daily=sunrise,sunset&timeformat=unixtime&timezone=auto&forecast_days=1`,
      { timeoutMs: 15_000 },
    ),
  )

  if (typeof current?.weather_code !== 'number') throw new Error('The weather lookup gave no weather.')
  const isElsewhere = offset !== new Date(now).getTimezoneOffset() * -60
  const minuteOf = (seconds: unknown) => {
    const time = new Date(Number(seconds) * 1000)

    return time.getHours() * 60 + time.getMinutes()
  }
  const [rise, set] = [minuteOf(daily?.sunrise?.[0]), minuteOf(daily?.sunset?.[0])]
  // Near the poles the sun may not rise or set, and then the usual hours stand.
  const isUsual = !isElsewhere && rise >= 60 && set <= 1380 && set - rise >= 180

  return { at: now, place, falling: falling(current.weather_code), isElsewhere, ...(isUsual ? { sun: { rise, set } } : {}) }
}

// When the drawn sun comes up and goes down.
const [RISE, SET] = [6 * 60 + 20, 18 * 60 + 50]

/** The minute to draw at `minute`, so the drawn sun rises and sets when the real one does. */
export function bySun(minute: number, sun: Report['sun']): number {
  if (sun === undefined) return minute
  const stops = [[0, 0], [sun.rise, RISE], [sun.set, SET], [1440, 1440]] as const
  const next = Math.max(1, stops.findIndex(([at]) => at >= minute))
  const [[a, from], [b, to]] = [stops[next - 1]!, stops[next]!]

  return Math.round(from + ((minute - a) / (b - a)) * (to - from))
}
