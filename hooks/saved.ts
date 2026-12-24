import type { EngineInterface } from 'claude-code'

import type { Choices, Moving, Own, Report, Tint } from '../types'
import { readEffects } from './effects'
import { isParts, type Saved } from './picture'

// Kept as files in one folder, not in `$.store`: that is one store for each
// installed copy of a mod, and every session should show the same background.

const TINT_NAMES: unknown[] = ['none', 'faint', 'light', 'half', 'clear', 'balanced', 'strong'] satisfies Tint[]
export const DEFAULTS: Choices = { choice: 'lake', tint: 'balanced', weather: 'none', sound: 'none', followsClock: true, moves: true, pictures: [] }
const WEATHERS: readonly unknown[] = ['rain', 'snow', 'fireflies', 'local']
const SOUND_NAMES: readonly unknown[] = ['calm', 'rain', 'waves', 'noise']
export const MOST_PICTURES = 12
const MOVES: readonly unknown[] = ['both', 'sky', 'water', 'camera'] satisfies Moving[]

/** A picture as saved, without what no version of this mod wrote. */
function readOwn({ id, name, moving, line, daylight, weatherAs, effects }: Own): Own {
  return { id, name, ...(MOVES.includes(moving) && { moving }), ...(typeof line === 'number' && line > 0 && line < 1 && { line }), ...(['full', 'soft', 'none'].includes(daylight!) && { daylight }), ...(['falls', 'light', 'none'].includes(weatherAs!) && { weatherAs }), ...(effects !== undefined && { effects: readEffects(effects) }) }
}

const drawn = new Map<string, Saved>()

let place: string | undefined

async function folder($: EngineInterface): Promise<string> {
  if (place !== undefined) return place
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) || `${(await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))}/.claude`

  return (place = `${config.replaceAll('\\', '/')}/mindscape`)
}

/** What a file of the mod's holds; undefined while there is none, or it was cut short. */
export async function readFile($: EngineInterface, name: 'focus.json' | 'music.json'): Promise<unknown> {
  try {
    return JSON.parse(await $.fs.read(`${await folder($)}/${name}`))
  } catch {
    return undefined
  }
}

export async function writeFile($: EngineInterface, name: 'focus.json' | 'music.json', value: unknown): Promise<void> {
  await $.fs.write(`${await folder($)}/${name}`, JSON.stringify(value))
}

export async function readSettings($: EngineInterface): Promise<Choices> {
  try {
    const saved = JSON.parse(await $.fs.read(`${await folder($)}/settings.json`)) as Partial<Choices>

    return {
      choice: typeof saved.choice === 'string' ? saved.choice : DEFAULTS.choice,
      tint: TINT_NAMES.includes(saved.tint) ? saved.tint! : DEFAULTS.tint,
      weather: WEATHERS.includes(saved.weather) ? saved.weather! : 'none',
      sound: SOUND_NAMES.includes(saved.sound) ? saved.sound! : 'none',
      followsClock: saved.followsClock !== false,
      moves: saved.moves !== false,
      pictures: Array.isArray(saved.pictures) ? saved.pictures.filter(p => /^p[0-9a-z]+$/.test(p?.id) && typeof p.name === 'string').map(readOwn) : [],
    }
  } catch {
    // Nothing saved yet, or a file cut short: the lake.
    return DEFAULTS
  }
}

export async function writeSettings($: EngineInterface, settings: Choices): Promise<void> {
  await $.fs.write(`${await folder($)}/settings.json`, JSON.stringify(settings, null, 2))
}

/** The last report any session looked up, so that several open at once ask only once. */
export async function readReport($: EngineInterface): Promise<Report | undefined> {
  try {
    const report = JSON.parse(await $.fs.read(`${await folder($)}/local-weather.json`)) as Report

    return typeof report?.at === 'number' && typeof report.place?.at === 'number' ? report : undefined
  } catch {
    return undefined
  }
}

export async function writeReport($: EngineInterface, report: Report): Promise<void> {
  await $.fs.write(`${await folder($)}/local-weather.json`, JSON.stringify(report))
}

/** Forgets where the person is, once they no longer ask for its weather. */
export async function removeReport($: EngineInterface): Promise<void> {
  try {
    await $.fs.remove(`${await folder($)}/local-weather.json`)
  } catch {
    // None was kept.
  }
}

export async function readPicture($: EngineInterface, id: string): Promise<Saved | undefined> {
  const held = drawn.get(id)

  if (held !== undefined) return held

  try {
    const saved = JSON.parse(await $.fs.read(`${await folder($)}/${id}.json`)) as Saved

    if (!Array.isArray(saved?.full?.shapes) || !Array.isArray(saved.thumb?.shapes)) return undefined
    if (!isParts(saved.parts)) delete saved.parts
    if (typeof saved.look !== 'string' || !/^[\w+/]+=*$/.test(saved.look)) delete saved.look
    drawn.set(id, saved)

    return saved
  } catch {
    return undefined
  }
}

export async function writePicture($: EngineInterface, id: string, saved: Saved): Promise<void> {
  await $.fs.write(`${await folder($)}/${id}.json`, JSON.stringify(saved))
  drawn.set(id, saved)
}

/** Removes the redrawn copy. The person's own image file is never touched. */
export async function removePicture($: EngineInterface, id: string): Promise<void> {
  drawn.delete(id)

  try {
    await $.fs.remove(`${await folder($)}/${id}.json`)
  } catch {
    // Another session removed it first.
  }
}
