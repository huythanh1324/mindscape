import type { Moving, Own } from '../types'
import { drawStars, lightAt } from './sky'

/** A color, and the outline of everything drawn in it. */
export type Shape = readonly [color: string, path: string]
/**
 * An image redrawn as shapes. `soft`, since 0.25: its smooth colors, as cells `cell`
 * wide, two of them past its edges, to be blurred together under the crisp `shapes`.
 * The widest color comes first, of `soft` where there is any.
 */
export type Picture = { width: number; height: number; shapes: Shape[]; soft?: Shape[]; cell?: number }

const widest = ({ soft, shapes }: Picture) => (soft?.[0] ?? shapes[0])?.[0]
/** A picture of the person's own: whole, and small for the list. */
/** `look`: the picture as it was, small, as a JPEG in base64, for Claude to see when it helps to choose. */
export type Saved = { full: Picture; thumb: Picture; parts?: Parts; look?: string }
/**
 * What Redraw.cs found that could move: the outlines of the open sky and of what
 * may be water, the waterline, from 0 at the top to 1 and 0 where it wasn't sure
 * of one, and the sky's color.
 */
export type Parts = { sky: string; water: string; line: number; light: string }

const OUTLINE = /^[Mlz\d\s-]*$/
export const isParts = (parts?: Partial<Parts>): parts is Parts =>
  typeof parts?.sky === 'string' && typeof parts.water === 'string' && OUTLINE.test(parts.sky) && OUTLINE.test(parts.water)
  && typeof parts.line === 'number' && /^#[0-9a-f]{6}$/.test(parts.light ?? '')

/** Where the waterline starts out in a picture that shows none. */
const LINE = 0.6

/** What the person can have move in a picture, with the most like the lake first. */
export function movesFor(parts?: Parts): Moving[] {
  if (parts === undefined) return ['camera']

  return [...(parts.sky && parts.water ? ['both' as const] : []), ...(parts.sky ? ['sky' as const] : []), ...(parts.water ? ['water' as const] : []), 'camera']
}

/**
 * What the card offers. Color alone takes a street or a table for water, so that is
 * offered only with a plain shore, or once Claude, who sees the picture, has chosen it.
 */
export const offered = (own: Pick<Own, 'moving'>, parts?: Parts): Moving[] =>
  movesFor(parts).filter(move => !hasWater(move) || move === own.moving || parts!.line > 0)

/** What moves in a picture: what was chosen for it, and until then only the view, as that suits any. */
export function moveOf({ moving, line }: Pick<Own, 'moving' | 'line'>, parts?: Parts): { moving: Moving; line: number } {
  const found = (parts?.line ?? 0) > 0

  return { moving: moving !== undefined && movesFor(parts).includes(moving) ? moving : 'camera', line: line ?? (found ? parts!.line : LINE) }
}

export const hasSky = (moving: Moving) => moving === 'both' || moving === 'sky'
export const hasWater = (moving: Moving) => moving === 'both' || moving === 'water'

/** An hour's light, how much of it a picture takes on, 0 to 1, and what the weather makes of it. */
export type Light = { minute: number; much: number; air?: 'rain' | 'snow' }

/** A sky darker than this is a night's. */
const DARK = 0.3

/** How bright a color is, 0 to 1. */
function brightness(color: string): number {
  const value = parseInt(color.slice(1), 16)

  return ((value >> 16) * 0.299 + ((value >> 8) & 255) * 0.587 + (value & 255) * 0.114) / 255
}

/**
 * Day and night in full belong to a scene under a sky that moves. Anything else, a
 * room or a portrait, only turns a little warmer and dimmer, and the less so the
 * darker it is already.
 */
export const daylightOf = (own: Pick<Own, 'moving' | 'line' | 'daylight'>, parts?: Parts) => own.daylight ?? (hasSky(moveOf(own, parts).moving) ? 'full' : 'soft')

export function lightFor(own: Pick<Own, 'moving' | 'line' | 'daylight'>, { full, parts }: Saved, minute?: number, air?: Light['air']): Light | undefined {
  const daylight = daylightOf(own, parts)
  if (minute === undefined || daylight === 'none') return air && { minute: 720, much: 0, air }
  if (daylight === 'full') return { minute, much: 1, air }

  return { minute, air, much: 0.4 * Math.min(1, Math.max(0.15, (brightness(widest(full) ?? '#000000') - 0.1) * 2.5)) }
}

/** Rain and snow come down under a sky that moves. Indoors, or over a portrait, they only change the light. */
export const weatherAsOf = (own: Pick<Own, 'moving' | 'line' | 'weatherAs'>, parts?: Parts) => own.weatherAs ?? (hasSky(moveOf(own, parts).moving) ? 'falls' : 'light')

/** Whether it is dark in the picture, 0 to 1: by the hour where it has day and night, else as it was made. */
export const darknessOf = (light: Light | undefined, parts?: Parts): number =>
  light?.much === 1 ? lightAt(light.minute).lamps : parts !== undefined && brightness(parts.light) < DARK ? 1 : 0

// The light of each hour, as in the lake wallpaper: brightness, color, then a warm
// and a cool tint.
const HOURS: readonly (readonly [hour: number, bright: number, vivid: number, warm: number, cool: number])[] = [
  [0, 0.48, 0.72, 0, 0.18],
  [5, 0.6, 0.82, 0.03, 0.1],
  [7, 0.86, 1.03, 0.07, 0.01],
  [10, 0.94, 1.02, 0.02, 0],
  [13, 0.96, 1.05, 0, 0],
  [16, 0.92, 1.04, 0.05, 0],
  [18, 0.8, 1.05, 0.1, 0.01],
  [20, 0.6, 0.88, 0.02, 0.1],
  [22, 0.49, 0.76, 0, 0.17],
  [24, 0.48, 0.72, 0, 0.18],
]
const WARM = [255, 150, 78] as const
const COOL = [20, 35, 82] as const

const SNOWY = [232, 238, 246] as const

function grade(color: string, { minute, much, air }: Light): string {
  const hour = minute / 60
  const next = Math.max(1, HOURS.findIndex(([at]) => at > hour))
  const [a, b] = [HOURS[next - 1]!, HOURS[next]!]
  const k = (hour - a[0]) / (b[0] - a[0])
  const at = (i: 1 | 2 | 3 | 4) => a[i] + (b[i] - a[i]) * k
  const some = (i: 1 | 2) => 1 - (1 - at(i)) * much
  const value = parseInt(color.slice(1), 16)
  const rgb = [value >> 16, (value >> 8) & 255, value & 255].map(c => c * some(1))
  const gray = rgb[0]! * 0.299 + rgb[1]! * 0.587 + rgb[2]! * 0.114

  // Under rain all is dimmer and grayer, and under snow paler, but for what is dark.
  const wet = air === 'rain' ? 0.84 : 1
  const pale = air === 'snow' ? (0.22 * gray) / 255 : 0
  const dull = air === undefined ? 1 : 0.78

  return '#' + rgb
    .map((c, i) => {
      const vivid = gray + (c - gray) * some(2) * dull
      const warm = vivid + (WARM[i]! - vivid) * at(3) * Math.min(1, much * 1.6)

      const lit = (warm + (COOL[i]! - warm) * at(4) * much) * wet

      return Math.min(255, Math.max(0, Math.round(lit + (SNOWY[i]! - lit) * pale))).toString(16).padStart(2, '0')
    })
    .join('')
}

/** The color of the clouds that pass over a picture: its own sky's, but paler, in the light of the hour. */
export function lightOf(parts?: Parts, light?: Light) {
  const value = parseInt((parts?.light ?? '#9fb4cc').slice(1), 16)
  // Clouds at night are only a little paler than the sky.
  const more = brightness(parts?.light ?? '#9fb4cc') < DARK ? 0.18 : 0.45
  const pale = '#' + [value >> 16, (value >> 8) & 255, value & 255].map(c => Math.round(c + (255 - c) * more).toString(16).padStart(2, '0')).join('')
  const lit = parseInt((light === undefined ? pale : grade(pale, light)).slice(1), 16)

  return { red: (lit >> 16) / 255, green: ((lit >> 8) & 255) / 255, blue: (lit & 255) / 255 }
}

/** The size a picture is drawn at where it isn't filling a window; what doesn't fit is cropped. */
export type Frame = { width: number; height: number }

/** The picture's shapes over its smooth colors and its widest one, so no hairline between two patches shows. */
function paintAll(picture: Picture, light?: Light): string {
  const { width, height, shapes, soft, cell } = picture
  const paint = (color: string) => (light === undefined ? color : grade(color, light))
  const first = widest(picture)
  const ground = first === undefined ? '#101828' : paint(first)
  const line = soft ? 1.2 : width > 800 ? 1.8 : 5
  // In the units of the cells, so the blur is a little over half of one.
  const smooth = soft === undefined ? '' : `<filter id="s" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation=".55"/></filter><g transform="scale(${cell})translate(-2 -2)" filter="url(#s)" shape-rendering="crispEdges">${soft
    .map(([color, path]) => `<path d="${path}" fill="${paint(color)}"/>`)
    .join('')}</g>`

  return `<rect width="${width}" height="${height}" fill="${ground}"/>${smooth}<g fill-rule="evenodd" stroke-width="${line}" stroke-linejoin="round">${shapes
    .map(([color, path]) => {
      const c = paint(color)

      return `<path d="${path}" fill="${c}" stroke="${c}"/>`
    })
    .join('')}</g>`
}

/** The app leaves a drawing out past 131,072 characters. */
export const ROOM = 130_000

/** How long the app makes a drawing when it writes it out again: each tag closed in full, and colors in CSS spelled out. */
const lengthOf = (svg: string) => svg.length + (svg.match(/\/>/g)?.length ?? 0) * 11 + (svg.match(/<style>[^<]*/g)?.join('').length ?? 0)

/** Draws a picture with as many of its shapes as there is room for: the last ones are its finest details. */
function fit(picture: Picture, room: number, draw: (picture: Picture) => string): string {
  let svg = draw(picture)
  let { shapes } = picture

  for (let over = lengthOf(svg) - room; over > 0 && shapes.length > 1; over = lengthOf(svg) - room) {
    let kept = shapes.length
    while (over > 0 && kept > 1) over -= shapes[--kept]![1].length + 45
    shapes = shapes.slice(0, kept)
    svg = draw({ ...picture, shapes })
  }

  return svg
}

const open = ({ width, height }: Picture, size = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg"${size} viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid slice">`

/** What is under the waterline, as a clip named `u`. */
const underLine = ({ width, height }: Picture, line: number) => {
  const y = Math.round(height * line)

  return `<clipPath id="u"><rect y="${y}" width="${width}" height="${height - y}"/></clipPath>`
}

/** The picture as an SVG that fills any window; in the light of an hour, if given. */
export function drawPicture(picture: Picture, light?: Light, frame?: Frame, room = ROOM): string {
  return fit(picture, room, some => `${open(some, frame && ` width="${frame.width}" height="${frame.height}"`)}${paintAll(some, light)}</svg>`)
}

/** The picture with what is to move tinted. */
export function drawChoice({ full, parts }: Saved, own: Pick<Own, 'moving' | 'line'>, frame: Frame): string {
  const { moving, line } = moveOf(own, parts)
  const sky = parts && hasSky(moving) ? `<path d="${parts.sky}" fill="#3f7bff" fill-opacity=".45" fill-rule="evenodd"/>` : ''
  const water = parts && hasWater(moving)
    ? `${underLine(full, line)}<path d="${parts.water}" clip-path="url(#u)" fill="#3f7bff" fill-opacity=".45" fill-rule="evenodd"/>`
    : ''

  // Small, in the card, where the finest details wouldn't show.
  return fit(full, 96_000, some => `${open(some, ` width="${frame.width}" height="${frame.height}"`)}${paintAll(some)}${sky}${water}</svg>`)
}

/**
 * The picture for own.ts to move: solid, but its sky and water very slightly
 * see-through, as sky.ts draws the lake's. Under the hours of night, with stars.
 */
export function drawLiving({ full, parts }: Saved, own: Pick<Own, 'moving' | 'line'>, light?: Light): string {
  const { moving, line } = moveOf(own, parts)
  const { width, height } = full
  const size = `width="${width}" height="${height}"`
  const sky = parts && hasSky(moving) ? parts.sky : ''
  const water = parts && hasWater(moving) ? parts.water : ''
  const stars = light?.much !== 1 || sky === '' ? '' : drawStars(light.minute)
  const night = stars && `<clipPath id="v"><path d="${sky}" clip-rule="evenodd"/></clipPath><g clip-path="url(#v)"><g transform="scale(${(Math.max(width / 1671, height / 940)).toFixed(3)})">${stars}</g></g>`

  return fit(full, ROOM, some => `${open(some)}<defs>${underLine(full, line)}<mask id="o" maskUnits="userSpaceOnUse" x="0" y="0" ${size}><rect ${size} fill="#fff"/><g fill="#f8f8f8" fill-rule="evenodd"><path d="${sky}"/><path d="${water}" clip-path="url(#u)"/></g></mask></defs><g mask="url(#o)">${paintAll(some, light)}${night}</g></svg>`)
}
