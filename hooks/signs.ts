// What the lake shows of what goes on in the session, packed into the one number
// live.ts takes for it, as a scene may have no more than 8.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

/** The bits above the weather's two. live.ts reads them by the same numbers, but for `mist`. */
export const SIGNS = {
  /** On for as long as it lasts. */
  working: 4, calm: 8, storm: 128, mist: 1024,
  /** Changes, on or off, each time it happens. */
  done: 16, fish: 32, lantern: 64, fireworks: 256, typing: 512,
} as const
type Sign = keyof typeof SIGNS

/** The least time between two of the same, in milliseconds: Claude may use dozens of tools a minute. */
const APART: Partial<Record<Sign, number>> = { fish: 6000, lantern: 9000, typing: 1500, storm: 12_000 }
const STORM_LASTS = 6000
/** How long mist stays at least, so that a quick summary is seen too. */
const MIST_LASTS = 5000
const EDITS = ['Edit', 'Write', 'NotebookEdit']
const SEARCHES = ['WebSearch', 'WebFetch']

const signs = atom({ plugin: 'mindscape', key: 'signs' } as const, 0)
const last: Partial<Record<Sign, number>> = {}

/** Read while drawing, it has the drawing done again when a sign changes. */
export async function readSigns($: EngineInterface): Promise<number> {
  return await read($, signs)
}

export const has = (all: number, sign: Sign) => Math.floor(all / SIGNS[sign]) % 2 === 1

/** Turns a sign on or off; with neither said, changes it. Never fails, as what it tells of matters more. */
export async function show($: EngineInterface, sign: Sign, isOn?: boolean) {
  try {
    const now = await $.clock.now()
    const before = last[sign]

    if (isOn !== false && before !== undefined && Math.abs(now - before) < (APART[sign] ?? 0)) return
    if (isOn !== false) last[sign] = now
    await update($, signs, all => (isOn === has(all, sign) ? all : all + (has(all, sign) ? -1 : 1) * SIGNS[sign]))
  } catch (error) {
    $.ui.log(String(error))
  }
}

/** A fresh start: nothing goes on yet, whatever a reload cut short. */
export async function clearSigns($: EngineInterface) {
  for (const sign of ['working', 'storm', 'mist'] as const) await show($, sign, false)
}

/** A fish jumps for an edit, a lantern rises for a search, and it rains a little on a failure. */
export async function showTool($: EngineInterface, tool: string, isError: boolean) {
  if (isError) {
    await show($, 'storm', true)
    $.clock.after(STORM_LASTS, () => show($, 'storm', false))
  } else if (EDITS.includes(tool)) await show($, 'fish')
  else if (SEARCHES.includes(tool)) await show($, 'lantern')
}

export async function clearMist($: EngineInterface) {
  $.clock.after(MIST_LASTS, () => show($, 'mist', false))
}
