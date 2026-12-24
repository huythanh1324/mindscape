import type { Weather } from '../types'

/** What can be drawn: `local` is turned into one of these first. */
export type Drawn = Exclude<Weather, 'local'>

// Weather laid over a finished background. Each fall is a few sheets of drops,
// every sheet one path moving as a whole, so only a handful of things animate.
// At rest, as for a person who asked for less motion, it reads as a still scene.

/** The part of the background it covers, in units of a window 1600 by 900. */
type Area = { width: number; height: number }

/** How far above the view a fall starts, so no drop is seen to come or go there: longer than any drop. */
const LEAD = 80

/** The same numbers in the same order each time, so a redraw doesn't reshuffle the drops. */
function numbers(seed: number) {
  let last = seed

  return (from: number, to: number) => {
    last = (last * 48271) % 2147483647

    return from + (last / 2147483647) * (to - from)
  }
}

/**
 * One sheet of drops, drawn twice: as it slides down by its own height, `LEAD`
 * and the view's, and across by `drift`, the copy above takes its place and the loop has no seam.
 */
function sheet(name: string, { width, height }: Area, drift: number, seconds: number, count: number, style: string, mark: (at: (from: number, to: number) => number) => string): string {
  const at = numbers(count * 7 + seconds * 100)
  const [tall, side] = [height + LEAD, Math.abs(drift)]
  const total = Math.round((count * (width + side * 2) * tall) / (1600 * 900))
  let path = ''

  for (let i = 0; i < total; i++) path += `M${Math.round(at(-side, width + side))} ${Math.round(at(-LEAD, height))}${mark(at)}`

  return `<g class="w-fall ${name}" style="animation-duration:${seconds}s"><path d="${path}" ${style}/><path d="${path}" transform="translate(${-drift} ${-tall})" ${style}/></g>`
}

function rain(area: Area): string {
  const drift = -Math.round(area.height * 0.12)
  const drops = (seconds: number, count: number, length: number, width: number, opacity: number) =>
    sheet('w-rain', area, drift, seconds, count, `fill="none" stroke="#d6e4ff" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linecap="round"`, at => {
      const down = Math.round(at(length * 0.7, length * 1.3))

      return `l${Math.round(down * -0.12)} ${down}`
    })

  return `<style>@keyframes w-rain{to{transform:translate(${drift}px,${area.height + LEAD}px)}}.w-rain{animation-name:w-rain}</style>${drops(1.9, 120, 24, 1.6, 0.42)}${drops(1.4, 75, 38, 2.2, 0.55)}${drops(1, 36, 58, 3, 0.65)}`
}

function snow(area: Area): string {
  const flakes = (seconds: number, count: number, size: number, opacity: number, sway: number) =>
    `<g class="w-sway" style="animation-duration:${sway}s">${sheet('w-snow', area, 0, seconds, count, `fill="none" stroke="#fff" stroke-width="${size}" stroke-opacity="${opacity}" stroke-linecap="round"`, () => 'h0')}</g>`

  return `<style>@keyframes w-snow{to{transform:translate(0,${area.height + LEAD}px)}}.w-snow{animation-name:w-snow}@keyframes w-sway{from{transform:translate(-14px,0)}to{transform:translate(14px,0)}}.w-sway{animation:w-sway ease-in-out infinite alternate}</style>${flakes(46, 120, 4, 0.7, 9)}${flakes(32, 75, 6.5, 0.82, 7)}${flakes(22, 34, 10, 0.92, 6)}`
}

function fireflies({ width, height }: Area): string {
  const at = numbers(77)
  const count = Math.round((34 * width) / 1600)
  let lights = ''

  for (let i = 0; i < count; i++) {
    const [x, y, size] = [Math.round(at(0, width)), Math.round(at(height * 0.42, height * 0.96)), at(0.7, 1.3).toFixed(2)]
    const [drift, glow] = [at(14, 26).toFixed(1), at(3, 6.5).toFixed(1)]
    lights += `<g class="w-roam w-roam${i % 4}" style="animation-duration:${drift}s;animation-delay:-${at(0, 26).toFixed(1)}s"><g transform="translate(${x} ${y}) scale(${size})"><g class="w-glow" style="animation-duration:${glow}s;animation-delay:-${at(0, 7).toFixed(1)}s"><circle r="26" fill="url(#w-light)"/><circle r="3.6" fill="#fdffd0"/></g></g></g>`
  }
  const roams = [[60, -46, -38, -70], [-54, -30, 34, -62], [44, 28, 78, -34], [-40, 24, -72, -40]]
    .map(([a, b, c, d], i) => `@keyframes w-roam${i}{33%{transform:translate(${a}px,${b}px)}66%{transform:translate(${c}px,${d}px)}}.w-roam${i}{animation-name:w-roam${i}}`)
    .join('')

  return `<style>${roams}.w-roam{animation-timing-function:ease-in-out;animation-iteration-count:infinite}@keyframes w-glow{from{opacity:.08}to{opacity:1}}.w-glow{opacity:.8;animation:w-glow ease-in-out infinite alternate}</style><radialGradient id="w-light"><stop offset="0" stop-color="#f4ff9a" stop-opacity=".9"/><stop offset=".35" stop-color="#d9f25f" stop-opacity=".4"/><stop offset="1" stop-color="#c8ea4a" stop-opacity="0"/></radialGradient>${lights}`
}

const DRAW = { rain, snow, fireflies }

/** `svg`, a finished background, with weather over it. */
export function addWeather(svg: string, weather: Drawn): string {
  if (weather === 'none') return svg
  const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg) ?? []
  // Better a background without weather than none.
  if (w === undefined || h === undefined) return svg
  const [width, height] = [Number(w), Number(h)]
  // A window shows the middle of a background that is wider or taller than it,
  // enlarged: drops are sized for what shows, and laid somewhat past it.
  const unit = Math.min(width / 1600, height / 900)
  const area = { width: Math.min(2400, Math.ceil(width / unit)), height: Math.min(1400, Math.ceil(height / unit)) }
  const [x, y] = [(width - area.width * unit) / 2, (height - area.height * unit) / 2]
  const end = svg.lastIndexOf('</svg>')

  return `${svg.slice(0, end)}<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${unit.toFixed(4)})"><style>.w-fall{animation-timing-function:linear;animation-iteration-count:infinite}@media (prefers-reduced-motion:reduce){.w-fall,.w-sway,.w-roam,.w-glow{animation:none}}</style>${DRAW[weather](area)}</g></svg>`
}
