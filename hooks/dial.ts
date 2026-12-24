import type { Focus, Phase } from '../types'
import { dayOf, elapsed, METHODS, nameOf } from './focus'

// The dial and the week's bars. The dial counts by itself, with CSS alone, so
// the panel is not redrawn each second under someone typing a task.

export const ACCENTS: Record<Phase, string> = { focus: '#f2a65a', rest: '#7cc7b5', long: '#8fb3ff' }
const FONT = `font-family="'Segoe UI Variable Display','Segoe UI',system-ui,sans-serif"`
const [WIDE, TALL] = [33, 66]

/**
 * One digit: a strip of `count` figures behind a slot, which moves on every
 * `step` seconds. `at` is where in its round it stands, in seconds.
 */
function digit(x: number, count: number, step: number, at: number, isDown: boolean, isRunning: boolean): string {
  const place = Math.min(count - 1, Math.floor(at / step))
  const figures = Array.from({ length: count }, (_, i) => `<text x="${WIDE / 2}" y="${i * TALL + 52}">${isDown ? count - 1 - i : i}</text>`).join('')
  const moves = isRunning ? `;animation:d${count} ${count * step}s steps(${count},end) -${at.toFixed(2)}s infinite` : ''

  return `<svg x="${x}" y="78" width="${WIDE}" height="${TALL}"><g style="transform:translateY(-${place * TALL}px)${moves}">${figures}</g></svg>`
}

export function drawDial({ method, timer }: Focus, now: number): string {
  const { phase, isRunning, length, round } = timer
  const spent = elapsed(timer, now) / 1000
  const isDown = length !== null
  const seconds = isDown ? Math.max(0, length / 1000 - spent) : spent
  // Counting down, a figure stands until its last second is over: 1:00 shows for all of it.
  const at = (count: number, step: number) => (isDown ? (count * step - 1 - seconds + 6000 * 100) % (count * step) : seconds % (count * step))
  const hundreds = Math.floor((isDown ? Math.ceil(seconds) : seconds) / 6000)
  const color = ACCENTS[phase]
  const around = 2 * Math.PI * 104
  const done = isDown ? Math.min(1, (spent * 1000) / length) : (seconds % 3600) / 3600
  const [from, to, lasts] = isDown ? [around * done, around, seconds] : [around * (1 - done), 0, 3600 - (seconds % 3600)]
  const { rounds } = METHODS[method]
  const filled = phase === 'long' ? rounds : round % rounds
  const dots = rounds === 1 ? '' : Array.from({ length: rounds }, (_, i) => `<circle cx="${120 + (i - (rounds - 1) / 2) * 16}" cy="170" r="5" fill="${i < filled ? color : '#fff'}" fill-opacity="${i < filled ? 1 : 0.22}"/>`).join('')
  const start = 120 - 2 * WIDE - 7

  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><style>@keyframes d10{from{transform:translateY(0)}to{transform:translateY(-${10 * TALL}px)}}@keyframes d6{from{transform:translateY(0)}to{transform:translateY(-${6 * TALL}px)}}@keyframes r{to{stroke-dashoffset:${to.toFixed(1)}}}</style><circle cx="120" cy="120" r="104" fill="#0a1026" fill-opacity=".35" stroke="#fff" stroke-opacity=".14" stroke-width="8"/><circle cx="120" cy="120" r="104" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" transform="rotate(-90 120 120)" stroke-dasharray="${around.toFixed(1)}" style="stroke-dashoffset:${from.toFixed(1)}${isRunning ? `;animation:r ${lasts.toFixed(1)}s linear forwards` : ''}"/><g ${FONT} text-anchor="middle" fill="#f3f5fb"><text x="120" y="70" font-size="20" fill="${color}">${nameOf({ ...timer, isRunning: true })}</text><g font-size="54" font-weight="300">${hundreds > 0 ? `<text x="${start - 12}" y="130">${hundreds}</text>` : ''}${digit(start, 10, 600, at(10, 600), isDown, isRunning)}${digit(start + WIDE, 10, 60, at(10, 60), isDown, isRunning)}<text x="120" y="126">:</text>${digit(127, 6, 10, at(6, 10), isDown, isRunning)}${digit(127 + WIDE, 10, 1, at(10, 1), isDown, isRunning)}</g>${dots}</g></svg>`
}

/** The last seven days' focus, today last. */
export function drawWeek(days: Focus['days'], now: number): string {
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now)
    date.setDate(date.getDate() - 6 + i)

    return { name: 'SMTWTFS'[date.getDay()]!, ms: days[dayOf(date.getTime())]?.ms ?? 0 }
  })
  const most = Math.max(3_600_000, ...week.map(({ ms }) => ms))
  const bars = week.map(({ name, ms }, i) => {
    const tall = ms === 0 ? 2 : Math.max(4, (ms / most) * 44)

    return `<rect x="${i * 40 + 8}" y="${(50 - tall).toFixed(1)}" width="24" height="${tall.toFixed(1)}" rx="3" fill="${ms === 0 ? '#fff' : ACCENTS.focus}" fill-opacity="${ms === 0 ? 0.2 : i === 6 ? 1 : 0.55}"/><text x="${i * 40 + 20}" y="66" fill="#fff" fill-opacity="${i === 6 ? 0.95 : 0.6}">${name}</text>`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="72" viewBox="0 0 280 72"><g ${FONT} font-size="12" text-anchor="middle">${bars.join('')}</g></svg>`
}
