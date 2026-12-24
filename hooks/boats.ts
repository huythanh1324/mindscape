// A boat on the lake for each helper agent at work. live.ts draws them where the
// background moves; this file does where it is a plain drawing.
// Lengths are in the lake's own units, 1671 by 940.

/** The most boats on the lake; the timer's row has the whole number. */
export const MOST_BOATS = 6

/** Where each boat lies, as live.ts has it in a wide window. */
const placeOf = (index: number) => {
  const slot = (3 + index * 5) % MOST_BOATS
  const y = 704 + ((slot * 5) % MOST_BOATS) * 8

  return { x: 90 + (slot + 0.5) * 111, y, scale: 0.8 + (y - 704) / 90 }
}

const HULL = 'M-20 0h40l6.300-9h-52.600z'
const SAILS = 'M1.200-12h22.800L1.200-56zM-2-12h-16L-2-48z'

/** The lake's drawing with `count` boats on it. */
export function addBoats(svg: string, count: number): string {
  const boats = Array.from({ length: Math.min(count, MOST_BOATS) }, (_, index) => {
    const { x, y, scale } = placeOf(index)
    const boat = `<path d="${SAILS}" fill="#f3e8d2"/><path d="M-.9-8h1.800v-50h-1.800z" fill="#4a3527"/><path d="${HULL}" fill="#7a3f2a"/>`

    return `<g transform="translate(${x} ${y}) scale(${scale.toFixed(2)})"><g transform="scale(1 -1)" opacity=".22">${boat}</g>${boat}</g>`
  })

  return boats.length === 0 ? svg : svg.replace(/<\/svg>\s*$/, `<g>${boats.join('')}</g></svg>`)
}

export const describeHelpers = (count: number) => `${count} ${count === 1 ? 'helper' : 'helpers'}`
