import { moveFrom } from './motion'
import {
  BASE, CLOUD_TOPS, CLOUDS, CRESCENT, GLITTER, LAMP_CORES, LAMP_REFLECTION, LAMPS, LAND, STARS, WATER_DARK, WATER_LIGHT,
} from './scene'

type Three = readonly [number, number, number]

type Look = {
  /** Minutes after local midnight. */
  at: number
  /** The sky from the top down to the mountains. */
  sky: readonly [string, string, string, string]
  /** The light on the land: how far it lifts the shadows (below 1) or sinks them, then red, green and blue. */
  lift: number
  light: Three
  /** How strong the land's own colors are, 1 as in the picture. */
  vivid: number
  cloud: string
  /** Each from 0 to 1. */
  cloudiness: number
  stars: number
  mist: number
  /** The cabin's windows and the dock's lanterns. */
  lamps: number
}

const at = (hour: number, minute = 0) => hour * 60 + minute

const NIGHT = {
  sky: ['#050a1c', '#0a1434', '#15244e', '#263462'],
  lift: 1.12, light: [0.36, 0.43, 0.66], vivid: 0.9, cloud: '#4b5887', cloudiness: 0.3, stars: 1, mist: 0.2, lamps: 1,
} as const

// The day in local time, at the hours the wallpaper changes. Every value in
// between is a blend, so to move sunrise or sunset change the times here and in
// SUN and MOON.
const LOOKS: readonly Look[] = [
  { at: at(0), ...NIGHT },
  { at: at(5), sky: ['#0a1130', '#182552', '#3a4177', '#735e86'], lift: 1.05, light: [0.5, 0.52, 0.75], vivid: 0.95, cloud: '#7f719f', cloudiness: 0.45, stars: 0.75, mist: 0.4, lamps: 1 },
  { at: at(6, 15), sky: ['#22397b', '#5564a3', '#b57f9c', '#f0a382'], lift: 0.94, light: [0.85, 0.76, 0.84], vivid: 1, cloud: '#f0a08f', cloudiness: 0.75, stars: 0.12, mist: 0.6, lamps: 0.8 },
  { at: at(7), sky: ['#3767ae', '#7390c4', '#d4a5a8', '#f8c383'], lift: 0.85, light: [1.02, 0.92, 0.88], vivid: 1.1, cloud: '#ffd0ac', cloudiness: 0.85, stars: 0, mist: 0.6, lamps: 0.4 },
  { at: at(10), sky: ['#2b6cb8', '#4f8fcf', '#83b3dc', '#b4d0e0'], lift: 0.66, light: [0.96, 1.03, 0.88], vivid: 1.5, cloud: '#eaf1f6', cloudiness: 0.8, stars: 0, mist: 0.2, lamps: 0 },
  { at: at(13), sky: ['#2264b2', '#4589c9', '#7bafd9', '#abcbdd'], lift: 0.62, light: [0.95, 1.04, 0.88], vivid: 1.6, cloud: '#eef4f8', cloudiness: 0.8, stars: 0, mist: 0.1, lamps: 0 },
  { at: at(16), sky: ['#326ead', '#6795c2', '#b2b8bf', '#e8c795'], lift: 0.7, light: [1.05, 0.98, 0.78], vivid: 1.4, cloud: '#fbe6c6', cloudiness: 0.8, stars: 0, mist: 0.12, lamps: 0.1 },
  { at: at(18), sky: ['#2c4590', '#6d5e9f', '#d4777f', '#ffab61'], lift: 0.9, light: [1.02, 0.8, 0.76], vivid: 1.15, cloud: '#ff9f7c', cloudiness: 0.9, stars: 0, mist: 0.25, lamps: 0.7 },
  { at: at(19), sky: ['#18245f', '#443f83', '#9b5681', '#da7f5f'], lift: 1, light: [0.74, 0.62, 0.76], vivid: 1, cloud: '#c0698a', cloudiness: 0.75, stars: 0.3, mist: 0.3, lamps: 1 },
  { at: at(20), sky: ['#0c163f', '#1f2b62', '#40417a', '#655384'], lift: 1.05, light: [0.5, 0.52, 0.75], vivid: 0.95, cloud: '#6b6496', cloudiness: 0.5, stars: 0.8, mist: 0.25, lamps: 1 },
  { at: at(22), ...NIGHT },
  { at: at(24), ...NIGHT },
]

const SUN = { rise: at(6, 20), set: at(18, 50), from: 190, to: 1190, low: 520, high: 85 }
const MOON = { rise: at(18, 45), set: at(30, 30), from: 330, to: 1500, low: 520, high: 90 }

const blend = (a: number, b: number, k: number) => a + (b - a) * k
const round = (value: number) => Math.round(value * 100) / 100
const parse = (hex: string): Three => {
  const n = parseInt(hex.slice(1), 16)

  return [n >> 16, (n >> 8) & 255, n & 255]
}
const format = (r: number, g: number, b: number) =>
  '#' + ((1 << 24) | (Math.min(255, Math.round(r)) << 16) | (Math.min(255, Math.round(g)) << 8) | Math.min(255, Math.round(b))).toString(16).slice(1)
const mix = (a: string, b: string, k: number) => {
  const [p, q] = [parse(a), parse(b)]

  return format(blend(p[0], q[0], k), blend(p[1], q[1], k), blend(p[2], q[2], k))
}

function lookAt(minute: number): Look {
  const next = Math.max(1, LOOKS.findIndex(look => look.at > minute))
  const a = LOOKS[next - 1]!
  const b = LOOKS[next]!
  const k = (minute - a.at) / (b.at - a.at)
  const part = (key: 'lift' | 'vivid' | 'cloudiness' | 'stars' | 'mist' | 'lamps') => round(blend(a[key], b[key], k))

  return {
    at: minute,
    sky: [mix(a.sky[0], b.sky[0], k), mix(a.sky[1], b.sky[1], k), mix(a.sky[2], b.sky[2], k), mix(a.sky[3], b.sky[3], k)],
    lift: part('lift'),
    light: [blend(a.light[0], b.light[0], k), blend(a.light[1], b.light[1], k), blend(a.light[2], b.light[2], k)],
    vivid: part('vivid'),
    cloud: mix(a.cloud, b.cloud, k),
    cloudiness: part('cloudiness'),
    stars: part('stars'),
    mist: part('mist'),
    lamps: part('lamps'),
  }
}

/** A color of the picture under the light of the hour. Pale ones, snow and mist, take on the clouds' color. */
function shade(color: string, look: Look): string {
  const [r, g, b] = parse(color)
  const gray = (r + g + b) / 3
  const lit = (value: number, light: number) =>
    255 * (Math.max(0, gray + (value - gray) * look.vivid) / 255) ** look.lift * light
  const pale = Math.min(1, Math.max(0, (gray - 95) / 90))

  return mix(format(lit(r, look.light[0]), lit(g, look.light[1]), lit(b, look.light[2])), look.cloud, pale * 0.42)
}

/** Where a light is on its arc from left to right, or undefined behind the mountains. */
function arc(minute: number, { rise, set, from, to, low, high }: typeof SUN) {
  const k = ((minute < rise ? minute + at(24) : minute) - rise) / (set - rise)

  return k >= 0 && k <= 1
    ? { x: round(blend(from, to, k)), y: round(low - (low - high) * Math.sin(Math.PI * k) ** 0.8), height: Math.sin(Math.PI * k) }
    : undefined
}

export function describeSky(minute: number): string {
  if (minute < at(5) || minute >= at(20)) return 'A starry night over a mountain lake, with a lit cabin on the shore'
  if (minute < at(8)) return 'Sunrise over a misty mountain lake with a cabin on the shore'
  if (minute < at(16, 30)) return 'A clear day over a mountain lake with a cabin on the shore'

  return 'Sunset over a mountain lake with a cabin on the shore'
}

const stops = (list: readonly (readonly [number, string, number?])[]) =>
  list.map(([offset, color, opacity]) => `<stop offset="${offset}" stop-color="${color}"${opacity === undefined ? '' : ` stop-opacity="${opacity}"`}/>`).join('')
const radial = (id: string, list: readonly (readonly [number, string, number])[]) => `<radialGradient id="${id}">${stops(list)}</radialGradient>`

/** The glows that STARS is drawn with: the Milky Way's, a star's, and a meteor's tail. */
const STAR_GLOW = radial('w', [[0, '#8fa2e6', 0.2], [0.5, '#6f7fce', 0.09], [1, '#6f7fce', 0]]) + radial('p', [[0, '#b583c9', 0.17], [1, '#b583c9', 0]])
  + radial('g', [[0, '#cfdcff', 0.45], [0.35, '#cfdcff', 0.1], [1, '#cfdcff', 0]])
  + `<linearGradient id="l" x1="1" y1="0" x2="0" y2="1">${stops([[0, '#ffffff', 0], [1, '#ffffff']])}</linearGradient>`

/** Of the sky and the water, behind the solid land: live.ts tells them apart by it. */
const SEE_THROUGH = 0.975

/** The banks of cloud along the mountains, which stand still where live.ts moves the rest. */
const lowOnly = (path: string) =>
  path.split(/(?=M)/).filter(part => Number(/^M-?[\d.]+[ ,]?(-?[\d.]+)/.exec(part)?.[1]) > 265).join('')
const BANKS = lowOnly(CLOUDS)
const BANK_TOPS = lowOnly(CLOUD_TOPS)

/** What live.ts needs to know of the hour. */
export function lightAt(minute: number) {
  const { cloud, mist, lamps } = lookAt(minute)
  const [red, green, blue] = parse(cloud).map(value => value / 255) as [number, number, number]

  return { red, green, blue, mist, lamps }
}

/** The stars of the hour on their own, or nothing by day, in the lake's units. */
export function drawStars(minute: number): string {
  const { stars } = lookAt(minute)

  return stars > 0 ? `<defs>${STAR_GLOW}</defs><g opacity="${stars}">${STARS}</g>` : ''
}

/** The same sun or moon, as bright as the hour has it, but where a round of focus puts it. */
function across(body: ReturnType<typeof arc>, { from, to, low, high }: typeof SUN, part?: number) {
  if (body === undefined || part === undefined) return body
  const k = 0.1 + 0.8 * Math.min(1, Math.max(0, part))

  return { ...body, x: round(blend(from, to, k)), y: round(low - (low - high) * Math.sin(Math.PI * k) ** 0.8) }
}

/** The whole scene at a minute after local midnight, 0 up to 1440, its movements `since` seconds into their round; `isLive` where live.ts plays over it. `part`, 0 to 1, is how far a round of focus has come: the sun or the moon crosses the sky with it. */
export function drawSky(minute: number, since = 0, isLive = false, part?: number): string {
  const look = lookAt(minute)
  const [top, high, low, edge] = look.sky
  const sun = across(arc(minute, SUN), SUN, part)
  const moon = across(arc(minute, MOON), MOON, part)
  const sunColor = mix(edge, '#fff1cf', sun ? 0.55 + 0.4 * sun.height : 1)
  const deep = shade('#2a3a52', look)
  const window = mix(shade('#46506a', look), '#ffa63a', look.lamps)
  const pane = mix(shade('#7d8ba3', look), '#ffe08a', look.lamps)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1671 940" preserveAspectRatio="xMidYMid slice"><style>${moveFrom(since)}</style><defs>
<linearGradient id="k" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="470">${stops([[0, top], [0.4, high], [0.75, low], [1, edge]])}</linearGradient>
<linearGradient id="q" gradientUnits="userSpaceOnUse" x1="0" y1="676" x2="0" y2="941">${stops([[0, mix(low, deep, 0.35)], [0.12, mix(low, deep, 0.5)], [0.6, mix(high, deep, 0.35)], [1, mix(top, deep, 0.3)]])}</linearGradient>
${STAR_GLOW}
${radial('h', [[0, '#dfe6ff', 0.32], [0.3, '#b9c7f7', 0.1], [1, '#b9c7f7', 0]])}
${radial('o', [[0, sunColor, 0.75], [0.12, sunColor, 0.4], [0.4, sunColor, 0.13], [1, sunColor, 0]])}
${radial('a', [[0, '#ffb14d', 0.6], [0.35, '#ff9a3a', 0.22], [1, '#ff9a3a', 0]])}
${radial('n', [[0, mix(look.cloud, low, 0.3), 0.55], [1, mix(look.cloud, low, 0.3), 0]])}
</defs>
<g opacity="${isLive ? SEE_THROUGH : 1}"><rect width="1672" height="690" fill="url(#k)"/>
${look.stars > 0 ? `<g opacity="${look.stars}">${STARS}</g>` : ''}
${moon ? `<g transform="translate(${moon.x} ${moon.y})"><circle r="130" fill="url(#h)"/><circle r="23.6" fill="${mix(high, '#8f9ccf', 0.12)}"/><path d="${CRESCENT}" fill="#f6f2e4"/></g>` : ''}
${sun ? `<g transform="translate(${sun.x} ${sun.y})"><circle r="430" fill="url(#o)"/><circle r="23" fill="${mix(sunColor, '#ffffff', 0.35)}"/></g>` : ''}
<g fill-rule="evenodd" transform="translate(-50 -23) scale(1.06)"><g class="c"><path d="${isLive ? BANKS : CLOUDS}" fill="${look.cloud}" opacity="${round(look.cloudiness * 0.5)}"/><path class="c1" d="${isLive ? BANK_TOPS : CLOUD_TOPS}" fill="${mix(look.cloud, '#ffffff', 0.15)}" opacity="${round(look.cloudiness * 0.6)}"/></g></g>
<rect y="676" width="1672" height="265" fill="url(#q)"/>
<g fill-rule="evenodd" transform="translate(-13 -10) scale(1.016)"><g class="d"><path d="${WATER_DARK[0]}" fill="${deep}" opacity=".4"/><path d="${WATER_DARK[1]}" fill="${deep}" opacity=".5"/></g><path class="r" d="${WATER_LIGHT[0]}" fill="${mix(low, look.cloud, 0.6)}" opacity=".26"/><path class="r r1" d="${WATER_LIGHT[1]}" fill="${look.cloud}" opacity=".26"/></g>
${sun ? `<g transform="translate(${sun.x} 0)" opacity="${round(1 - 0.72 * sun.height)}"><ellipse cy="770" rx="95" ry="190" fill="url(#o)"/><g transform="translate(-250 0)"><path class="g" d="${GLITTER}" fill="${sunColor}" opacity=".75"/></g></g>` : ''}
${moon ? `<g transform="translate(${moon.x} 0)" opacity=".3"><g transform="translate(-250 0)"><path class="g" d="${GLITTER}" fill="#cfdcff"/></g></g>` : ''}
${look.lamps > 0.05 ? `<g opacity="${look.lamps}"><path class="l" d="${LAMP_REFLECTION}" fill="#ffb14d"/></g>` : ''}</g>
<g fill-rule="evenodd" stroke-width=".9" stroke-linejoin="round"><path d="${BASE}" fill="${shade('#2c3542', look)}"/>${LAND.map(([color, d]) => { const c = shade(color, look); return `<path d="${d}" fill="${c}" stroke="${c}"/>` }).join('')}</g>
${look.mist > 0 ? `<g fill="url(#n)" opacity="${look.mist}"><g class="n"><ellipse cx="420" cy="585" rx="420" ry="46"/><ellipse cx="1040" cy="560" rx="260" ry="34"/></g><g class="n1"><ellipse cx="820" cy="610" rx="380" ry="40"/><ellipse cx="120" cy="655" rx="300" ry="34"/></g></g>` : ''}
${sun && sun.height < 0.75 ? `<circle cx="${sun.x}" cy="${sun.y}" r="260" fill="url(#o)" opacity="${round(0.4 * (0.75 - sun.height))}"/>` : ''}
<path d="${LAMPS}" fill="${window}" fill-rule="evenodd"/><path d="${LAMP_CORES}" fill="${pane}" fill-rule="evenodd"/>
${look.lamps > 0.05 ? `<g opacity="${look.lamps}"><g fill="url(#a)"><circle cx="1319" cy="582" r="60"/><circle cx="1318" cy="640" r="120"/><circle cx="1457" cy="638" r="100"/></g><g class="f" fill="url(#a)"><circle cx="975" cy="743" r="62"/><circle cx="1109" cy="742" r="62"/><circle cx="1262" cy="754" r="56"/></g></g>
<g fill="${mix(look.cloud, '#ffffff', 0.2)}" opacity="${round(look.lamps * 0.5)}"><ellipse class="s" cx="1379" cy="494" rx="7" ry="13" opacity=".4"/><ellipse class="s s1" cx="1383" cy="480" rx="9" ry="15" opacity=".25"/><ellipse class="s s2" cx="1380" cy="488" rx="8" ry="14" opacity=".15"/></g>` : ''}
</svg>`
}
