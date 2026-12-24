import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Focus, Phase, Track } from '../types'
import { dayOf, describeTimer, endOf, inWords, newFocus, repair, settle, tipFor } from './focus'
import { MOST_TRACKS, readLink, titleOf } from './music'
import { readFile, writeFile } from './saved'

// The focus timer and the playlist, kept in files so that every session shows
// the same ones: start in one, pause in another.

const focus = atom({ plugin: 'mindscape', key: 'focus' } as const, newFocus(0), { shape: 'focus-5' })
/** Moves on when what is said of the time does, to draw it again. */
const drawnAt = atom({ plugin: 'mindscape', key: 'drawnAt' } as const, 0)
const tracks = atom({ plugin: 'mindscape', key: 'tracks' } as const, [], { shape: 'tracks-1' })
const note = atom({ plugin: 'mindscape', key: 'note' } as const, '')

// Read while drawing, each has the drawing done again when it changes.
export async function readNote($: EngineInterface): Promise<string> {
  return await read($, note)
}

export async function readPlaylist($: EngineInterface): Promise<Track[]> {
  return await read($, tracks)
}

/** The timer, and the time to draw it at. */
export async function readFocus($: EngineInterface): Promise<{ current: Focus; now: number }> {
  await read($, drawnAt)

  return { current: await read($, focus), now: await $.clock.now() }
}

let held: Focus | undefined
let said = ''

async function hold($: EngineInterface, next: Focus, now: number) {
  const isNew = JSON.stringify(held) !== JSON.stringify(next)
  held = next

  if (isNew) await update($, focus, () => next)
  const words = `${dayOf(now)} ${describeTimer(next, now)}`

  if (isNew || words !== said) {
    said = words
    await update($, drawnAt, () => now)
  }
}

/** Takes in the timer as saved, and moves it on if a part has run out. */
export async function catchUp($: EngineInterface, edit: (now: Focus, at: number) => Focus = same => same) {
  const now = await $.clock.now()
  const saved = repair(await readFile($, 'focus.json'), now)
  const { focus: settled, ended } = settle(saved, now)
  const next = edit(settled, now)

  if (next !== saved) await writeFile($, 'focus.json', next)
  await hold($, next, now)
  // Only the session that found it run out says so, so many at once don't ring together.
  if (ended !== undefined) announce($, ended, next)
}

function wordsFor(ended: Phase | 'trial', { timer, thoughts }: Focus): string {
  if (ended === 'trial') return '5 minutes done. Keep going, or stop here?'

  if (ended !== 'focus') return 'Break over. Ready to focus again?'
  const waiting = thoughts.length === 0 ? tipFor(timer.round) : `${count(thoughts.length, 'saved thought')} to look at.`

  return `Focus round done. Take ${inWords(timer.length ?? 0)}. ${waiting}`
}

function announce($: EngineInterface, ended: Phase | 'trial', next: Focus) {
  const text = wordsFor(ended, next)
  $.ui.toast(text, { timeoutMs: 12_000 })
  // Either may have no way to be heard here, and the toast has said it.
  void $.ui.notify(text, { title: 'Focus', key: 'focus' }).catch(() => {})
  void $.audio.play({ asset: 'sounds/chime.wav' }, { gain: 0.6 }).catch(() => {})
}

const LOOK_EVERY = 5000

/** Keeps up with the clock and the other sessions from now on, waking early for the end of a part. */
export async function keepUp($: EngineInterface) {
  try {
    await catchUp($)
  } catch (error) {
    // A file held by another session: the next look finds it free.
    $.ui.log(String(error))
  }
  const end = held === undefined ? undefined : endOf(held.timer)
  const wait = end === undefined ? LOOK_EVERY : Math.min(LOOK_EVERY, Math.max(50, end - (await $.clock.now())))
  $.clock.after(wait, () => keepUp($))
}

const isTrack = (track: any): track is Track => /^[\w-]{5,80}$/.test(track?.id) && (track.kind === 'video' || track.kind === 'list') && typeof track.title === 'string'

async function readTracks($: EngineInterface): Promise<Track[]> {
  const saved = await readFile($, 'music.json')

  return Array.isArray(saved) ? saved.filter(isTrack).slice(0, MOST_TRACKS) : []
}

export async function catchUpMusic($: EngineInterface, edit?: (now: Track[]) => Track[]) {
  const saved = await readTracks($)
  const next = edit?.(saved) ?? saved

  if (next !== saved) await writeFile($, 'music.json', next)
  if (JSON.stringify(await read($, tracks)) !== JSON.stringify(next)) await update($, tracks, () => next)
}

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? '' : 's'}`

/** Adds every YouTube link in `text`, one or many. */
export async function addTracks($: EngineInterface, text: string) {
  const words = text.split(/[\s,]+/).filter(word => word !== '')

  if (words.length === 0) return
  await update($, note, () => 'Adding…')
  const have = new Set((await readTracks($)).map(({ id }) => id))
  const found: Track[] = []
  let missed = 0
  let again = 0

  for (const word of words) {
    const link = readLink(word)

    if (link !== undefined && have.has(link.id)) {
      again++
      continue
    }
    const title = link === undefined || have.size >= MOST_TRACKS ? undefined : await titleOf($, link)

    if (link === undefined || title === undefined) {
      missed++
      continue
    }
    have.add(link.id)
    found.push({ ...link, title })
  }

  if (found.length > 0) await catchUpMusic($, now => [...now, ...found.filter(({ id }) => now.every(track => track.id !== id))].slice(0, MOST_TRACKS))
  const parts = [
    found.length > 0 && `Added ${count(found.length, 'link')}.`,
    again > 0 && `${count(again, 'link')} already in the list.`,
    missed > 0 && (have.size >= MOST_TRACKS ? `The list is full at ${MOST_TRACKS}.` : `${count(missed, 'link')} didn't lead to a YouTube video or playlist.`),
  ]
  await update($, note, () => parts.filter(Boolean).join(' '))
}
