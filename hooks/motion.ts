// How the lake moves: slowly, and in step with the clock. A scene drawn again,
// for the hour or the weather, starts its animations over, so each one is given
// a head start to where it already was, and nothing on screen jumps.

/** Every movement comes round within this many seconds, a whole number of times. */
export const ROUND_SECONDS = 300

type Movement = {
  name: string
  /** One way, for a movement that goes there and back; else the whole of it. */
  seconds: number
  /** Goes there and back, easing at each end. */
  sways: boolean
  headStart: number
  keyframes?: string
  /** Moves as another one does, at its own time. */
  like?: string
}

const sway = (name: string, seconds: number, headStart: number, from: string, to: string): Movement =>
  ({ name, seconds, sways: true, headStart, keyframes: `from{${from}}to{${to}}` })

export const MOVEMENTS: readonly Movement[] = [
  // Stars, in four groups.
  sway('t', 10, 0, 'opacity:.4', 'opacity:1'),
  { name: 't1', seconds: 12.5, sways: true, headStart: 4, like: 't' },
  { name: 't2', seconds: 15, sways: true, headStart: 7, like: 't' },
  { name: 't3', seconds: 7.5, sways: true, headStart: 2, like: 't' },
  // A meteor.
  { name: 'm', seconds: 75, sways: false, headStart: 0, keyframes: '0%,50%{opacity:0;transform:none}50.5%{opacity:.9}52%,100%{opacity:0;transform:translate(-420px,190px)}' },
  // Lantern light, and the chimney's smoke in three puffs.
  sway('f', 5, 0, 'opacity:.72', 'opacity:1'),
  { name: 's', seconds: 15, sways: false, headStart: 0, keyframes: '0%{opacity:0;transform:none}20%{opacity:.5}100%{opacity:0;transform:translate(34px,-110px)}' },
  { name: 's1', seconds: 15, sways: false, headStart: 5, like: 's' },
  { name: 's2', seconds: 15, sways: false, headStart: 10, like: 's' },
  // Clouds, whose bright tops go a little further.
  sway('c', 50, 20, 'transform:translate(-42px)', 'transform:translate(42px)'),
  sway('c1', 50, 20, 'transform:translate(-8px)', 'transform:translate(8px)'),
  // Water: dark ripples against light ones, which take turns to shine.
  sway('d', 7.5, 0, 'transform:translate(-7px,-1px)', 'transform:translate(7px,1.5px)'),
  sway('r', 6, 0, 'opacity:.14;transform:translate(9px,1px)', 'opacity:.38;transform:translate(-9px,-1px)'),
  { name: 'r1', seconds: 7.5, sways: true, headStart: 7.5, like: 'r' },
  // Sun or moon on the water, and the lanterns'.
  sway('g', 5, 0, 'opacity:.5;transform:translate(-5px)', 'opacity:.95;transform:translate(5px)'),
  sway('l', 6, 3, 'opacity:.7;transform:translate(-2px)', 'opacity:1;transform:translate(2px)'),
  // Mist over the shore, two banks passing each other.
  sway('n', 30, 10, 'transform:translate(-70px)', 'transform:translate(70px)'),
  sway('n1', 37.5, 30, 'transform:translate(60px,4px)', 'transform:translate(-60px,-4px)'),
]

const KEYFRAMES = MOVEMENTS.map(({ name, keyframes }) => (keyframes === undefined ? '' : `@keyframes ${name}{${keyframes}}`)).join('')
const STILL = '@media (prefers-reduced-motion:reduce){g,path,ellipse{animation:none!important}}'

/** `svg` with every part of it at rest, weather included. */
export const holdStill = (svg: string): string =>
  svg.replace(/<\/svg>$/, '<style>g,path,ellipse,circle{animation:none!important}</style></svg>')

/** The scene's style sheet, `since` seconds into a round. */
export const moveFrom = (since: number): string =>
  MOVEMENTS.map(({ name, seconds, sways, headStart, like }) =>
    `.${name}{animation:${like ?? name} ${seconds}s ${sways ? 'ease-in-out infinite alternate' : 'linear infinite'} -${since + headStart}s}`,
  ).join('') + KEYFRAMES + STILL
