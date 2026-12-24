// How Claude helps with a wallpaper in the chat: the tool it has for it, and what it
// is told once a picture is there. What the tool does is in register.tsx.
import type { Choices, Daylight, Effects, Moment, Moving, Own, Tint, Weather, WeatherAs } from '../types'
import { CARRIED, EFFECTS, MOMENTS, readEffects, USUAL } from './effects'
import { daylightOf, hasWater, moveOf, movesFor, weatherAsOf, type Saved } from './picture'

const MOVES: Record<Moving, string> = {
  both: 'the sky moves so, and the water ripples',
  sky: 'only the sky moves: clouds drift, and birds pass where it is light, or now and then a shooting star where it is dark',
  water: 'only the water moves: it ripples',
  camera: 'the view drifts slowly, in soft moving light; suits any picture',
}
const DAYLIGHT: Record<Daylight, string> = {
  full: 'day and night: the light of each hour, dark at night, when stars come out where the sky moves',
  soft: 'a little warmer in the evening and a little dimmer at night, without stars; suits any picture',
  none: 'always as it is; a picture made at night stays night',
}
const WEATHER_AS: Record<WeatherAs, string> = {
  falls: 'rain and snow come down over it',
  light: 'it only turns a little dimmer and cooler in rain, or paler in snow; suits any picture',
  none: 'no weather shows',
}
const TINTS: readonly Tint[] = ['none', 'faint', 'light', 'half', 'clear', 'balanced', 'strong']
const WEATHERS: readonly Weather[] = ['none', 'local', 'rain', 'snow', 'fireflies']
const ACTIONS = ['add', 'choose', 'show', 'set', 'play'] as const

const listed = (all: Record<string, string>) => Object.entries(all).map(([name, what]) => `${name}: ${what}`).join('; ')

export const TOOL = {
  name: 'wallpaper',
  title: 'Wallpaper',
  description: `Puts a picture of the person's own behind this app as a living wallpaper, and changes how it moves and what happens in it as they work. Use it when they want a picture, attached or on their computer, as their wallpaper or background here, or want the wallpaper to look or behave differently.
Start with "add" (the picture attached to their latest message, or the file at "path"), or "choose" to have them pick a file in a window. Neither changes the wallpaper yet: the answer says what the picture allows and how to guide them to a look that suits it. "show" gives the same for a picture added before. "set" applies a look. "play" plays an event once, so that they can see its effect.`,
  searchHint: 'wallpaper background picture image backdrop theme',
  whenToUse: 'The person wants a picture as the wallpaper or background of this app, or wants the wallpaper changed.',
  inputSchema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ACTIONS },
      path: { type: 'string', description: 'For "add": the full path of an image file. Leave it out for the picture attached to their latest message.' },
      picture: { type: 'string', description: 'For "show", "set": the id of the picture, or "lake" for the mountain lake. Left out, the one added last, or else the one in use.' },
      name: { type: 'string', description: 'For "add", "set": a name of a few words for what it shows, in their language. Give one to an attached picture, which comes without a name.' },
      moves: { type: 'string', enum: Object.keys(MOVES), description: `For "set". ${listed(MOVES)}` },
      waterline: { type: 'number', description: 'For "set", only for a picture with water that moves: how far down the water begins, from 0 at the top to 1 at the bottom.' },
      daylight: { type: 'string', enum: Object.keys(DAYLIGHT), description: `For "set": how this picture changes over the day. ${listed(DAYLIGHT)}` },
      weatherAs: { type: 'string', enum: Object.keys(WEATHER_AS), description: `For "set": how this picture shows the weather, when there is some. ${listed(WEATHER_AS)}` },
      effects: {
        type: 'object',
        description: `For "set": what happens in the picture at each event. ${listed(EFFECTS)}.`,
        properties: {
          ...Object.fromEntries(Object.entries(MOMENTS).map(([moment, when]) => [moment, { type: 'string', enum: Object.keys(EFFECTS), description: `When ${when}` }])),
          wind: { type: 'string', enum: CARRIED, description: 'What the wind carries' },
          working: { type: 'string', enum: ['lights', 'none'], description: 'While Claude works: small warm lights float about' },
          failed: { type: 'string', enum: ['shower', 'none'], description: 'When something fails: a short shower of rain, or of snow where the wind carries snow' },
        },
      },
      weather: { type: 'string', enum: WEATHERS, description: 'For "set": the weather for every wallpaper, all the time; fireflies are small lights that float about. "local" matches the weather where they are, and sends their internet address to GeoJS and their rough place to Open-Meteo, so only on their word.' },
      timeOfDay: { type: 'boolean', description: 'For "set": false stops every wallpaper from changing over the day, whatever its daylight' },
      overlay: { type: 'string', enum: TINTS, description: 'For "set": how dark the panels over the picture are, from clear to nearly solid, to keep text readable' },
      motion: { type: 'boolean', description: 'For "set": false holds everything still, effects too' },
      event: { type: 'string', enum: Object.keys(MOMENTS), description: 'For "play"' },
    },
    required: ['action'],
  },
}
/** As the engine lists it. */
export const TOOL_NAME = 'mcp__mindscape__wallpaper'

export type Asked = {
  action: (typeof ACTIONS)[number]
  path?: string
  picture?: string
  own: Partial<Own>
  /** For every wallpaper alike. */
  all: Partial<Pick<Choices, 'weather' | 'followsClock' | 'tint' | 'moves'>>
  event?: Moment
}

/** What the model asked for, without what the tool doesn't have. */
export function readAsked(input: unknown): Asked | undefined {
  const from = (input ?? {}) as Record<string, unknown>
  const pick = <T extends string>(all: readonly T[], value: unknown) => (all.includes(value as T) ? (value as T) : undefined)
  const action = pick(ACTIONS, from.action)

  if (action === undefined) return undefined
  const moving = pick(Object.keys(MOVES) as Moving[], from.moves)
  const line = typeof from.waterline === 'number' && from.waterline >= 0.2 && from.waterline <= 0.94 ? Math.round(from.waterline * 1000) / 1000 : undefined
  const effects = readEffects(from.effects)
  const name = typeof from.name === 'string' ? from.name.replace(/\s+/g, ' ').trim().slice(0, 40) : ''
  const daylight = pick(Object.keys(DAYLIGHT) as Daylight[], from.daylight)
  const weatherAs = pick(Object.keys(WEATHER_AS) as WeatherAs[], from.weatherAs)
  const weather = pick(WEATHERS, from.weather)
  const tint = pick(TINTS, from.overlay)

  return {
    action,
    path: typeof from.path === 'string' && from.path !== '' ? from.path : undefined,
    picture: typeof from.picture === 'string' && from.picture !== '' ? from.picture : undefined,
    own: { ...(name !== '' && { name }), ...(moving && { moving }), ...(line !== undefined && { line }), ...(daylight && { daylight }), ...(weatherAs && { weatherAs }), ...(Object.keys(effects).length > 0 && { effects }) },
    all: {
      ...(weather && { weather }), ...(tint && { tint }),
      ...(typeof from.timeOfDay === 'boolean' && { followsClock: from.timeOfDay }), ...(typeof from.motion === 'boolean' && { moves: from.motion }),
    },
    event: pick(Object.keys(MOMENTS) as Moment[], from.event),
  }
}

const GUIDE = `Now guide the person in the chat, in their language and in plain words, without ids, setting names or numbers.
1. Look at the picture. Say in a sentence or two what it shows and what would suit it, and that it was redrawn as shapes of color.
2. Ask one question with the AskUserQuestion tool: three finished looks made for this picture, your pick first with "(Recommended)" in its label. A look is how the picture moves, how it changes over the day, and what happens in it as they work. Say in each description what they will see: how it moves, how it changes over the day, when they send a message, while Claude works, and when Claude finishes. Make the three really different, and one of them calm, with few effects or none. Where only the slow camera suits the picture, let them differ in what happens.
3. Apply the look they choose with "set", all of it in one call. Give every event an effect, "none" included, so that nothing is left to chance. Leave out weather, timeOfDay, overlay and motion, which are for every wallpaper, unless they ask for one.
4. Say briefly what will happen when, also for the events that the question left out, offer to play an event so that they can see it, and say that they can ask for any change.

The picture can be of anything: a place, a room, a person, a pet, an object, a drawing, a pattern. Go by what you see in it, not by what it could be.

How it moves: the slow camera suits every picture. What else it can move as was found by color alone, so a wall may pass for sky, and a road, a floor or a field for water. Offer sky or water only where you clearly see it in the picture, and where there is none, don't mention it. For water that moves, give the waterline too, but don't bring it up.

How it changes over the day: full day and night belong to an open-air scene in daylight. Use soft or none for anything else: a room, a person, an object, a drawing, a pattern, or a picture where it is night already.

How it shows the weather: rain and snow come down only in an open-air scene. Use light for anything else, or none where the colors matter. Set it in every look, and mention it only if there is weather now.

What happens in it: the same event should not look the same in every picture. Choose effects that could really happen in this scene, or that share its mood, colors and time of day. Leave out what would be out of place, such as weather indoors or birds where there is no open air. Light is out of place nowhere: a glow, sparks, warm lights. When in doubt, choose fewer.`

/** What the model reads about a picture: what is so now, what there is to choose, and how to go on. */
export function describe(own: Own, saved: Saved, { choice, weather, followsClock, tint, moves }: Choices): string {
  const { moving, line } = moveOf(own, saved.parts)
  const effects: Required<Effects> = { ...USUAL, ...own.effects }

  return `Picture "${own.name}", id ${own.id}${choice === own.id ? ', in use' : ', added but not in use yet'}. It was redrawn as shapes of color; the file is unchanged.
It can move as: ${movesFor(saved.parts).map(move => `${move} (${MOVES[move]})`).join('; ')}.
Now: moves ${moving}${hasWater(moving) ? `, waterline ${line.toFixed(2)}` : ''}; daylight ${daylightOf(own, saved.parts)}; weatherAs ${weatherAsOf(own, saved.parts)}; effects ${JSON.stringify(effects)}.
For every wallpaper: weather ${weather}, timeOfDay ${followsClock}, overlay ${tint}, motion ${moves}.

${GUIDE}`
}
