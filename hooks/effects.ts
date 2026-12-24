// Which effect each event has in a picture of the person's own. The lake has its
// own answers, in live.ts; here they are chosen for the picture, as what suits one
// is out of place in another.
import type { Carried, Effect, Effects, Moment } from '../types'
import { has, SIGNS } from './signs'

export const EFFECTS: Record<Effect, string> = {
  none: 'nothing',
  wind: 'a gust of wind that carries leaves, petals, snow or sparks, and ripples any water that moves',
  birds: 'a few birds fly off, or a shooting star after dark',
  star: 'a shooting star, at any hour',
  lantern: 'a paper lantern rises',
  fireworks: 'four bursts of fireworks',
  glow: 'a soft ring of light widens over the picture',
}
export const MOMENTS: Record<Moment, string> = {
  sent: 'they send a message',
  done: 'Claude finishes an answer',
  edit: 'Claude changes a file',
  search: 'Claude searches the web',
  round: 'they finish a focus round',
}
export const CARRIED: readonly Carried[] = ['leaves', 'petals', 'snow', 'sparks']

/** What a picture has until something else is chosen for it: light, which is out of place nowhere. */
export const USUAL: Required<Effects> = {
  sent: 'wind', done: 'glow', edit: 'none', search: 'none', round: 'fireworks', wind: 'sparks', working: 'lights', failed: 'none',
}

/** The bits own.ts reads for the effects that pass, but for the wind, which has a value of its own. */
const BITS: Partial<Record<Effect, number>> = { birds: 16, star: 32, lantern: 64, fireworks: 256, glow: 512 }

const isOne = <T extends string>(all: readonly T[], value: unknown): value is T => all.includes(value as T)

/** Of what was saved or asked for, only what there is. */
export function readEffects(from: unknown): Effects {
  if (typeof from !== 'object' || from === null) return {}
  const given = from as Record<string, unknown>
  const effects: Effects = {}

  for (const moment of Object.keys(MOMENTS) as Moment[]) {
    const effect = given[moment]
    if (isOne(Object.keys(EFFECTS) as Effect[], effect)) effects[moment] = effect
  }
  if (isOne(CARRIED, given.wind)) effects.wind = given.wind
  if (isOne(['lights', 'none'] as const, given.working)) effects.working = given.working
  if (isOne(['shower', 'none'] as const, given.failed)) effects.failed = given.failed

  return effects
}

/** own.ts tells as many looks apart. */
const LOOKS = 16
let playing: { key: string; look: number } | undefined

/**
 * A number for a picture with its effects, another one each time either changes. The
 * same events come to other bits in another look, and by this own.ts knows that
 * nothing happened, and ends what still plays of the look before.
 */
export function numberLook(picture: string, chosen: Effects | undefined): number {
  const key = JSON.stringify([picture, { ...USUAL, ...chosen }])
  if (playing?.key !== key) playing = { key, look: playing === undefined ? 0 : (playing.look + 1) % LOOKS }

  return playing.look
}

/** What has happened so far: the signs, and whether messages sent and rounds finished come to an odd number. */
type Happened = { signs: number; isSentOdd: boolean; isRoundOdd: boolean; isFocusing: boolean; look: number }

/**
 * The two values own.ts takes for all of it. Each event only ever changes a bit, so
 * an effect that several events share changes with each of them.
 */
export function packEffects(chosen: Effects | undefined, { signs, isSentOdd, isRoundOdd, isFocusing, look }: Happened) {
  const effects = { ...USUAL, ...chosen }
  const odd: Record<Moment, boolean> = { sent: isSentOdd, done: has(signs, 'done'), edit: has(signs, 'fish'), search: has(signs, 'lantern'), round: isRoundOdd }
  const isOdd = (effect: Effect) => (Object.keys(odd) as Moment[]).filter(moment => effects[moment] === effect && odd[moment]).length % 2 === 1
  let cues = isFocusing ? SIGNS.calm : 0

  for (const [effect, bit] of Object.entries(BITS) as [Effect, number][]) if (isOdd(effect)) cues += bit
  if (effects.working === 'lights' && has(signs, 'working')) cues += SIGNS.working
  if (effects.failed === 'shower' && has(signs, 'storm')) cues += SIGNS.storm

  return { cues, sent: look * 8 + CARRIED.indexOf(effects.wind) * 2 + (isOdd('wind') ? 1 : 0) }
}
