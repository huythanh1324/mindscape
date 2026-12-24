import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, ThemeSetArgs } from 'claude-code'

import type { Adding, Choices, Local, Moving, Own, Tab, Tint, Weather, WeatherAs } from '../types'
import { LAKE_THUMB } from './lake-thumb'
import { ACCENTS } from './dial'
import { actionOf, describeTimer, elapsed, isUnderway, nameOf, skip, stop, timerNow, toggle } from './focus'
import { addBoats, describeHelpers, MOST_BOATS } from './boats'
import { bySun, FRESH, lookUp, STALE } from './local'
import { numberLook, packEffects } from './effects'
import { describe, readAsked, TOOL, TOOL_NAME } from './guide'
import { ROOM, darknessOf, drawChoice, drawLiving, drawPicture, hasWater, lightFor, lightOf, moveOf, movesFor, offered, weatherAsOf, type Picture, type Saved } from './picture'
import { SOUNDS } from './music'
import { DEFAULTS, MOST_PICTURES, readPicture, readReport, readSettings, removePicture, removeReport, writePicture, writeReport, writeSettings } from './saved'
import { catchUp, catchUpMusic, keepUp, readFocus } from './sitting'
import { holdStill, ROUND_SECONDS } from './motion'
import { clearMist, clearSigns, has, readSigns, show as showSign, showTool, SIGNS } from './signs'
import { describeSky, drawSky, lightAt } from './sky'
import type { ClockProps } from './clock'
import { drawPager, pageOf } from './pager'
import { drawFocus, drawMusic, drawTasks } from './tabs'
import { addWeather, type Drawn } from './weather'
import { canChoose, pickFile, redraw } from './windows'

const SCENE = 'mindscape'
/** The weather, by live.ts's number for it. */
const FALLING: Record<Drawn, number> = { none: 0, rain: 1, snow: 2, fireflies: 3 }
/** The side panel earlier versions had. */
const OLD_PANEL = 'background'
// Dark enough to read on over any background, as the row has no glass of its own.
// On the desktop a step of padding is about 8 pixels across and 4 down.
const FRAME = { borderStyle: 'round', borderColor: 'promptBorder', backgroundColor: '#0a1026', marginBottom: 1, padding: 2 } as const
/** Of the card, in characters: with fewer, its halves stand one above the other. */
const WIDE = 64
/** With as many, the timer has room for a third column. */
const WIDEST = 84
// `/focus` and `/background` are Claude's own.
const FOCUS_COMMAND = 'mindscape'
const COMMAND = 'mindscape-wallpaper'
const TABS: Record<Tab, string> = { focus: 'Focus', tasks: 'Tasks', music: 'Music', background: 'Background', settings: 'Settings' }
const STEP_MINUTES = 5
/** How long a round without an end takes the sun to cross the sky, in milliseconds. */
const OPEN_ROUND = 60 * 60_000
/** Where a message comes from when the person sent it themselves; the desktop app's arrive as `sdk`. */
const OWN: string[] = ['composer', 'bridge', 'sdk']
const LAKE = 'lake'
// Every card is the same shape, so the gallery's rows line up whatever the image.
const CARD = { width: 480, height: 216 }
/** The most room a new picture's preview takes, in pixels. */
const PREVIEW = { width: 280, height: 150 }
const BLANK: Picture = { ...CARD, shapes: [] }

const TINTS: Record<Tint, { label: string; opacity: number }> = {
  none: { label: 'None', opacity: 0 },
  faint: { label: 'Very light (20%)', opacity: 0.2 },
  light: { label: 'Light (35%)', opacity: 0.35 },
  half: { label: 'Medium (50%)', opacity: 0.5 },
  clear: { label: 'Dark (68%)', opacity: 0.68 },
  balanced: { label: 'Darker (80%)', opacity: 0.8 },
  strong: { label: 'Darkest (90%)', opacity: 0.9 },
}
const WEATHERS: Record<Weather, string> = { none: 'None', local: 'Match local weather', rain: 'Rain', snow: 'Snow', fireflies: 'Floating lights' }
const WEATHER_AS: Record<WeatherAs, string> = { falls: 'Falling', light: 'Soft light', none: 'Hidden' }
const MOVES: Record<Moving, string> = { both: 'Sky and water', sky: 'Sky', water: 'Water', camera: 'Slow camera' }
const FULL = `You have ${MOST_PICTURES} pictures, the most it keeps. Remove one first.`
/** The sign that has each event play. */
const PLAYS = { done: 'done', edit: 'fish', search: 'lantern', round: 'fireworks' } as const

type Image = { name: string } & ({ path: string } | { base64: string })
/** The last image the person sent, in memory alone and never read unless they ask for it as their wallpaper. */
let attached: Image | undefined
const IDLE: Adding = { step: 'idle', text: '' }

const minute = atom({ plugin: 'mindscape', key: 'minute' } as const, 0)
const settings = atom({ plugin: 'mindscape', key: 'choices' } as const, DEFAULTS, { shape: 'settings-4' })
const progress = atom({ plugin: 'mindscape', key: 'adding' } as const, IDLE, { shape: 'progress-1' })
const tab = atom({ plugin: 'mindscape', key: 'tab' } as const, 'focus')
const isCardOpen = atom({ plugin: 'mindscape', key: 'isCardOpen' } as const, false)
const WAITING: Local = { step: 'waiting' }
const local = atom({ plugin: 'mindscape', key: 'local' } as const, WAITING, { shape: 'local-1' })
const fresh = atom({ plugin: 'mindscape', key: 'fresh' } as const, '')
const sent = atom({ plugin: 'mindscape', key: 'sent' } as const, 0)
const helpers = atom({ plugin: 'mindscape', key: 'helpers' } as const, 0)

// The app draws its own text for dark mode at every hour, so the words never
// flip color mid-conversation. The glass has no blur, so the picture stays sharp
// behind the panels.
const look = ({ tint, sound }: Choices): ThemeSetArgs => ({
  sound: SOUNDS[sound].sound,
  backdrop: { scene: SCENE, glass: { blur: 0, tint: '#0a1026', opacity: TINTS[tint].opacity } },
  overrideColorScheme: 'dark',
})

async function setLook($: EngineInterface, choices: Choices) {
  try {
    return await $.theme.set(look(choices))
  } catch (error) {
    // An app from before themes had sound refuses the whole look for it.
    $.ui.log(String(error))

    return await $.theme.set(look({ ...choices, sound: 'none' }))
  }
}

/** Takes in the time, in steps too small to notice, and what another session changed. */
async function refresh($: EngineInterface) {
  const now = new Date(await $.clock.now())
  const step = Math.floor((now.getHours() * 60 + now.getMinutes()) / STEP_MINUTES) * STEP_MINUTES

  if ((await read($, minute)) !== step) await update($, minute, () => step)
  await show($, await readSettings($))
  await catchUpMusic($)
  await countHelpers($)
  // Not waited for: a slow network must not hold up a session's start.
  void followWeather($)
}

/** Counts the helper agents at work, but for one that is just ending, which is still listed. */
async function countHelpers($: EngineInterface, ending?: string) {
  try {
    const busy = (await $.agent.list()).filter(({ id, status }) => id !== ending && ['pending', 'running', 'waiting'].includes(status))

    if ((await read($, helpers)) !== busy.length) await update($, helpers, () => busy.length)
  } catch (error) {
    $.ui.log(String(error))
  }
}

const RETRY = 5 * 60_000
let lastTry = -Infinity
let isLooking = false

/** Keeps the local weather up to date while the person has chosen to match it. */
async function followWeather($: EngineInterface) {
  const isWanted = async () => (await read($, settings)).weather === 'local'

  if (isLooking || !(await isWanted())) return
  isLooking = true

  try {
    const now = await $.clock.now()
    const last = await readReport($)
    const age = last === undefined ? Infinity : Math.abs(now - last.at)

    if (last !== undefined && age < FRESH) {
      await know($, { step: 'known', report: last })

      return
    }

    if (Math.abs(now - lastTry) < RETRY) return
    lastTry = now

    try {
      const report = await lookUp($, last, now)

      // Turned off while it was asking: then nothing is kept.
      if (!(await isWanted())) return
      await writeReport($, report)
      await know($, { step: 'known', report })
    } catch (error) {
      $.ui.log(String(error))
      await know($, last !== undefined && age < STALE ? { step: 'known', report: last } : { step: 'failed' })
    }
  } finally {
    isLooking = false
  }
}

async function know($: EngineInterface, next: Local) {
  if (JSON.stringify(await read($, local)) !== JSON.stringify(next)) await update($, local, () => next)
}

async function chooseWeather($: EngineInterface, weather: Weather) {
  await change($, now => ({ ...now, weather }))

  if (weather === 'local') {
    lastTry = -Infinity
    await followWeather($)
  } else {
    await know($, WAITING)
    await removeReport($)
  }
}

function describeLocal({ step, report }: Local): string {
  if (step === 'failed') return "Couldn't get the local weather. It will try again in a few minutes."
  if (report === undefined) return 'Looking up the local weather…'
  const { name } = report.place
  const now = report.falling === 'none' ? 'no rain or snow now' : `${report.falling} now`

  return `${name}: ${now}.${report.isElsewhere ? ' That place is in another time zone, so a VPN may be hiding where you are.' : ''}`
}

/** Draws this session by `next`. */
async function show($: EngineInterface, next: Choices) {
  const last = await read($, settings)

  if (JSON.stringify(last) !== JSON.stringify(next)) await update($, settings, () => next)
  if (last.tint !== next.tint || last.sound !== next.sound) await setLook($, next)
}

/** An image of the message being sent, whole. */
async function readAttached($: EngineInterface, id: string, name = 'Picture'): Promise<Image | undefined> {
  try {
    let base64 = ''
    let offset: number | undefined = 0

    while (offset !== undefined) {
      const slice = await $.prompt.media({ id, offset })
      if (slice.base64 === undefined) return undefined
      base64 += slice.base64
      offset = slice.next
    }

    return { name, base64 }
  } catch (error) {
    $.ui.log(String(error), { to: 'debug' })

    return undefined
  }
}

/** Changes what is saved, starting from what is saved now, so two sessions don't undo each other. */
async function change($: EngineInterface, edit: (now: Choices) => Choices) {
  const next = edit(await readSettings($))
  await writeSettings($, next)
  await show($, next)
}

const say = ($: EngineInterface, step: Adding['step'], text: string) => update($, progress, () => ({ step, text }))

/** Redraws an image and keeps it, for the person to see before it is used. */
async function keepPicture($: EngineInterface, image: Image): Promise<string> {
  if ((await readSettings($)).pictures.length >= MOST_PICTURES) throw new Error(FULL)
  await say($, 'converting', 'Redrawing your image…')
  const picture = await redraw($, image)
  const id = `p${(await $.clock.now()).toString(36)}`
  const name = (image.name.split(/[\\/]/).pop() ?? '').replace(/\.[^.]*$/, '').slice(0, 40) || 'Picture'
  await writePicture($, id, picture)
  await change($, now => ({ ...now, pictures: [...now.pictures, { id, name }] }))
  await update($, fresh, () => id)
  await say($, 'idle', '')

  return id
}

/** Has the person pick an image, and keeps it; undefined when they close the window. */
async function choosePicture($: EngineInterface): Promise<string | undefined> {
  const { step } = await read($, progress)

  if (step === 'choosing' || step === 'converting') throw new Error('A picture is being added already.')

  try {
    if ((await readSettings($)).pictures.length >= MOST_PICTURES) throw new Error(FULL)
    await say($, 'choosing', 'Choose an image in the window that opened.')
    const path = await pickFile($)
    if (path !== undefined) return await keepPicture($, { path, name: path })
    await say($, 'idle', '')

    return undefined
  } catch (error) {
    $.ui.log(String(error))
    await say($, 'failed', error instanceof Error ? error.message : 'That image could not be added.')
    throw error
  }
}

/** The card's button: once a picture is there, Claude takes over in the chat. */
async function addPicture($: EngineInterface) {
  let id: string | undefined

  try {
    id = await choosePicture($)
  } catch {
    // The card says why.
  }
  if (id === undefined) return
  const name = (await read($, settings)).pictures.find(own => own.id === id)?.name ?? 'Picture'

  try {
    await $.prompt.submit({
      text: `The person chose a new wallpaper in the Mindscape card: "${name}". Call the ${TOOL_NAME} tool with action "show" and picture "${id}", then guide them to a look that suits it.`,
      consent: `Pressed "Choose image…" and picked "${name}" as the new wallpaper`,
    })
  } catch (error) {
    // The card has the same choices, so nothing is lost.
    $.ui.log(String(error))
  }
}

/** Does what Claude asks of the wallpaper tool, and answers with what it reads. */
async function serve($: EngineInterface, input: unknown): Promise<{ text: string; look?: string }> {
  const asked = readAsked(input)

  if (asked === undefined) throw new Error('There is no such action.')
  const { action, path, own: edits, all, event } = asked

  if (action === 'play') {
    if (event === undefined) throw new Error('Say which event to play.')
    if (event === 'sent') await update($, sent, was => 1 - was)
    else await showSign($, PLAYS[event])

    return { text: 'It is playing now, for a few seconds.' }
  }

  if (action === 'add' || action === 'choose') {
    if (!(await canChoose($))) throw new Error('Adding a picture works on Windows only for now.')
    if (path !== undefined && !/^[a-z]:[\\/]/i.test(path)) throw new Error('Give the full path of a file on this computer, such as C:\\Pictures\\lake.png.')
    if (action === 'add' && path === undefined && attached === undefined) throw new Error('No picture came with their latest messages. Ask them to attach one, or use "choose".')
    const id = action === 'choose' ? await choosePicture($) : await addFrom($, path === undefined ? attached! : { path, name: path })
    if (id !== undefined && edits.name !== undefined) await edit($, id, { name: edits.name })

    return id === undefined ? { text: 'They closed the window without choosing a picture.' } : await tell($, id)
  }
  const now = await readSettings($)
  const id = asked.picture ?? ((await read($, fresh)) || now.choice)
  const isOwn = now.pictures.some(own => own.id === id)

  if (!isOwn && id !== LAKE) throw new Error(`There is no picture "${id}". There are: ${[LAKE, ...now.pictures.map(own => `${own.id} ("${own.name}")`)].join(', ')}.`)
  if (action === 'show') return isOwn ? await tell($, id) : { text: `The mountain lake is in use. It has effects of its own that can't be changed. Their pictures: ${now.pictures.map(own => `${own.id} ("${own.name}")`).join(', ') || 'none yet'}.` }
  if (!isOwn && Object.keys(edits).length > 0) throw new Error('How the mountain lake moves and answers events is its own, and only a picture of theirs can be changed so.')
  const saved = isOwn ? await readPicture($, id) : undefined
  if (edits.moving !== undefined && !movesFor(saved?.parts).includes(edits.moving)) throw new Error(`This picture can move only as: ${movesFor(saved?.parts).join(', ')}.`)

  await change($, was => ({ ...was, ...all, choice: id, pictures: was.pictures.map(own => (own.id === id ? { ...own, ...edits, ...(edits.effects && { effects: { ...own.effects, ...edits.effects } }) } : own)) }))
  await update($, fresh, () => '')
  if (all.weather === 'local') void followWeather($)

  return { text: `Done: "${isOwn ? (edits.name ?? now.pictures.find(own => own.id === id)!.name) : 'Mountain lake'}" is the wallpaper now, in every session, with what was asked for.` }
}

async function addFrom($: EngineInterface, image: Image): Promise<string> {
  try {
    return await keepPicture($, image)
  } catch (error) {
    await say($, 'idle', '')
    throw error
  }
}

async function tell($: EngineInterface, id: string): Promise<{ text: string; look?: string }> {
  const now = await readSettings($)
  const own = now.pictures.find(picture => picture.id === id)
  const saved = await readPicture($, id)

  if (own === undefined || saved === undefined) throw new Error('That picture is gone.')

  return { text: describe(own, saved, now), look: saved.look }
}

async function use($: EngineInterface, id: string) {
  await change($, now => ({ ...now, choice: id }))
  await update($, fresh, () => '')
}

async function remove($: EngineInterface, id: string) {
  await change($, now => ({
    ...now,
    choice: now.choice === id ? LAKE : now.choice,
    pictures: now.pictures.filter(picture => picture.id !== id),
  }))
  await removePicture($, id)
  await update($, fresh, last => (last === id ? '' : last))
}

const edit = ($: EngineInterface, id: string, edits: Partial<Own>) =>
  change($, now => ({ ...now, pictures: now.pictures.map(own => (own.id === id ? { ...own, ...edits } : own)) }))

/** What moves in a picture of the person's own, for them to change. */
function drawMoves($: EngineInterface, { Box, Select, Text }: Elements['desktop'], own: Own, { parts }: Saved) {
  const options = offered(own, parts)

  if (options.length < 2) return <Text dimColor>The view drifts slowly, in soft moving light.</Text>

  return (
    <Box flexShrink={0}>
      <Select
        key="moving"
        label="Moves"
        value={moveOf(own, parts).moving}
        options={options.map(value => ({ value, label: MOVES[value] }))}
        onSelect={value => void edit($, own.id, { moving: value as Moving })}
      />
    </Box>
  )
}

/** Opens the card above the message box on one of its tabs. */
async function openCard($: EngineInterface, next: Tab) {
  await update($, tab, () => next)
  await update($, isCardOpen, () => true)

  return { text: `${TABS[next]} card opened above the message box.` }
}

/** Opens the card on the timer, or with it open there, goes back to the timer's row alone. */
async function showTimer($: EngineInterface) {
  const isShowing = (await read($, isCardOpen)) && (await read($, tab)) === 'focus'
  await catchUp($, now => ({ ...now, isPinned: true }))

  if (!isShowing) {
    const { text } = await openCard($, 'focus')

    return { text: `${text} Type /${FOCUS_COMMAND} again for the timer alone.` }
  }
  await update($, isCardOpen, () => false)

  return { text: `Timer alone shown above the message box. Type /${FOCUS_COMMAND} again to open the card.` }
}

// Every tab has to fit without scrolling: see pager.tsx.
async function drawBackgrounds($: EngineInterface, table: Elements['desktop'], isWide: boolean) {
  const { Box, Button, Svg, Text } = table
  const { choice, pictures } = await read($, settings)
  const { step, text } = await read($, progress)
  const freshId = await read($, fresh)
  const isAble = await canChoose($)
  const isBusy = step === 'choosing' || step === 'converting'
  const newest = pictures.find(({ id }) => id === freshId)
  const preview = newest && (await readPicture($, newest.id))
  const said = text !== '' && <Text color={step === 'failed' ? 'error' : undefined}>{text}</Text>

  if (newest && preview) {
    const { width, height } = preview.full
    const scale = Math.min(PREVIEW.width / width, PREVIEW.height / height)
    const size = { width: Math.round(width * scale), height: Math.round(height * scale) }

    return (
      <Box gap={2} alignItems="center">
        <Box flexShrink={0}>
          <Svg source={drawChoice(preview, newest, size)} alt={`Preview of ${newest.name}, with what will move tinted`} {...size} />
        </Box>
        <Box flexDirection="column" gap={1} flexShrink={1} minWidth={0}>
          <Text bold wrap="truncate-end">New: {newest.name}</Text>
          <Text dimColor>Pick a look with Claude in the chat, or here.{moveOf(newest, preview.parts).moving !== 'camera' && ' Tinted parts move.'}</Text>
          {drawMoves($, table, newest, preview)}
          {said}
          <Box gap={1}>
            <Button key="apply" variant="primary" label="Apply" onPress={() => use($, newest.id)} />
            <Button key="discard" label="Discard" onPress={() => remove($, newest.id)} />
          </Box>
        </Box>
      </Box>
    )
  }
  const across = isWide ? 4 : 2
  const row = await pageOf($, 'gallery', [{ id: LAKE, name: 'Mountain lake' }, ...pictures], across)
  const cards = await Promise.all(
    row.shown.map(async ({ id, name }) => ({ id, name, thumb: id === LAKE ? LAKE_THUMB : (await readPicture($, id))?.thumb })),
  )

  return (
    <Box flexDirection="column" gap={1}>
      <Box alignItems="center" justifyContent="space-between" gap={1}>
        {isAble && !isBusy && (
          <Box alignItems="center" gap={2} flexShrink={1} minWidth={0}>
            <Button key="choose" variant="primary" label="Choose image…" onPress={() => addPicture($)} />
            <Text dimColor>Claude sees a small copy and suggests looks in the chat.</Text>
          </Box>
        )}
        {!isAble && <Text dimColor>Choosing your own image works on Windows only for now.</Text>}
        {isBusy && said}
        {drawPager($, table, row)}
      </Box>
      {!isBusy && said}
      <Box gap={1}>
        {cards.map(({ id, name, thumb }) => {
          const isUsed = id === choice

          return (
            <Box key={`card-${id}`} flexDirection="column" width={`${100 / across}%`} minWidth={0}>
              <Button key={`use-${id}`} plain label={isUsed ? `${name}, in use` : `Use ${name}`} onPress={() => (isUsed ? undefined : use($, id))}>
                <Box borderStyle="round" borderColor={isUsed ? 'claude' : 'promptBorder'} overflow="hidden">
                  <Svg source={drawPicture(thumb ?? BLANK, undefined, CARD)} alt={name} />
                </Box>
              </Button>
              <Box alignItems="center" justifyContent="space-between" gap={1}>
                <Box flexShrink={1} minWidth={0}>
                  <Text bold={isUsed} wrap="truncate-end">{name}</Text>
                </Box>
                <Box flexShrink={0}>
                  {id !== LAKE ? <Button key={`remove-${id}`} plain dimColor label="Remove" onPress={() => remove($, id)} /> : isUsed && <Text dimColor>In use</Text>}
                </Box>
              </Box>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}

async function drawSettings($: EngineInterface, table: Elements['desktop'], isWide: boolean) {
  const { Box, Button, Select, Text } = table
  const { choice, pictures, tint, weather, followsClock, moves } = await read($, settings)
  const own = pictures.find(({ id }) => id === choice)
  const saved = own && (await readPicture($, own.id))
  const pair = { flexDirection: isWide ? 'row' : 'column', gap: isWide ? 3 : 1 } as const
  const half = { alignItems: 'center', justifyContent: 'space-between', gap: 1, minWidth: 0, ...(isWide && { width: '50%' }) } as const

  return (
    <Box flexDirection="column" gap={2}>
      <Box {...pair}>
        <Box {...half}>
          <Select
            key="weather"
            label="Weather"
            value={weather}
            options={(Object.keys(WEATHERS) as Weather[]).map(value => ({ value, label: WEATHERS[value] }))}
            onSelect={value => void chooseWeather($, value as Weather)}
          />
        </Box>
        <Box {...half}>
          <Select
            key="tint"
            label="Dark overlay"
            value={tint}
            options={(Object.keys(TINTS) as Tint[]).map(value => ({ value, label: TINTS[value].label }))}
            onSelect={value => void change($, now => ({ ...now, tint: value as Tint }))}
          />
        </Box>
      </Box>
      <Box {...pair}>
        <Box {...half}>
          <Text>Motion</Text>
          <Button key="motion" label={moves ? 'On' : 'Off'} onPress={() => change($, now => ({ ...now, moves: !now.moves }))} />
        </Box>
        <Box {...half}>
          <Text>Follow the time of day</Text>
          <Button key="clock" label={followsClock ? 'On' : 'Off'} onPress={() => change($, now => ({ ...now, followsClock: !now.followsClock }))} />
        </Box>
      </Box>
      {own && saved && (
        <Box flexWrap="wrap" columnGap={3} rowGap={1} alignItems="center">
          {moves && saved.parts && drawMoves($, table, own, saved)}
          {weather !== 'none' && (
            <Box flexShrink={0}>
              <Select
                key="weather-as"
                label="Weather on this picture"
                value={weatherAsOf(own, saved.parts)}
                options={(Object.keys(WEATHER_AS) as WeatherAs[]).map(value => ({ value, label: WEATHER_AS[value] }))}
                onSelect={value => void edit($, own.id, { weatherAs: value as WeatherAs })}
              />
            </Box>
          )}
        </Box>
      )}
      <Box flexDirection="column">
        {weather === 'local' && <Text>{describeLocal(await read($, local))}</Text>}
        <Text dimColor>Local weather finds your city from your internet address (GeoJS), then asks Open-Meteo.</Text>
      </Box>
    </Box>
  )
}

/** The light of the hour, and what the session makes of it: a lamp lit while Claude works, dark clouds, mist. */
function lightNow(at: number, all: number) {
  const { red, green, blue, mist, lamps } = lightAt(at)
  const dim = has(all, 'storm') ? 0.6 : 1

  return { red: red * dim, green: green * dim, blue: blue * (dim === 1 ? 1 : 0.68), mist: has(all, 'mist') ? 1 : mist, lamps: has(all, 'working') ? Math.max(lamps, 0.6) : lamps }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // A reload ends whatever was being added: without this, its button would never come back.
    await say($, 'idle', '')
    await clearSigns($)
    await $.ui.close({ id: OLD_PANEL })
    await refresh($)
    const current = await read($, settings)
    const set = await setLook($, current)

    if (!set.isDrawn) {
      $.ui.log(set.reason)
    }
    // Checked each minute, so a computer that slept catches up soon after it wakes.
    $.clock.every(60_000, () => refresh($))
    await keepUp($)

    try {
      await $.tool.register({ ...TOOL, name: 'wallpaper' })
    } catch (error) {
      $.ui.log(String(error))
    }

    // Last, and alone: a name another mod holds is refused, and costs only the command.
    for (const [name, description] of [[FOCUS_COMMAND, 'Open the focus timer, or shrink it to one row'], [COMMAND, 'Choose the background behind the conversation']] as const) {
      try {
        await $.command.register({ name, description })
      } catch (error) {
        $.ui.log(String(error))
      }
    }

    return next(e)
  })

  on('command.run', { command: FOCUS_COMMAND }, $ => showTimer($))
  on('command.run', { command: COMMAND }, $ => openCard($, 'background'))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { current, now } = await readFocus($)
    const isOn = isUnderway(current.timer, now)

    if (e.surface !== 'desktop') {
      if (!isOn) return next(e)
      const { Box, Button, Text } = $.ui.resolve(e)

      return (
        <Box gap={1} alignItems="center" justifyContent="space-between">
          <Text bold>{describeTimer(current, now)}</Text>
          <Button key="toggle" label={actionOf(current.timer)} onPress={() => catchUp($, toggle)} />
        </Box>
      )
    }
    const table = $.ui.resolve(e)
    const { Box, Button, Client, Text } = table

    if (await read($, isCardOpen)) {
      const showing = await read($, tab)
      const isWide = e.props.bodyColumns >= WIDE

      return (
        <Box {...FRAME} flexDirection="column" gap={2}>
          <Box alignItems="center" justifyContent="space-between" gap={1}>
            <Box gap={1}>
              {(Object.keys(TABS) as Tab[]).map(name => (
                <Button key={`tab-${name}`} variant={name === showing ? 'primary' : 'secondary'} label={TABS[name]} onPress={() => update($, tab, () => name)} />
              ))}
            </Box>
            <Button key="close" label={isWide ? 'Close' : '✕'} onPress={() => update($, isCardOpen, () => false)} />
          </Box>
          {showing === 'focus'
            ? await drawFocus($, table, e.props.bodyColumns >= WIDEST)
            : showing === 'tasks'
              ? await drawTasks($, table, isWide)
            : showing === 'music'
              ? await drawMusic($, table, (await read($, settings)).sound, edit => change($, edit), isWide)
              : showing === 'background'
                ? await drawBackgrounds($, table, isWide)
                : await drawSettings($, table, isWide)}
        </Box>
      )
    }

    if (!isOn && !current.isPinned) return next(e)
    const timer = timerNow(current, now)
    const { phase, isRunning, length, trial } = timer
    const spent = elapsed(timer, now)
    const isAsked = trial === 'over'
    const task = phase === 'focus' ? current.tasks.find(({ id }) => id === current.task) : undefined
    const working = await read($, helpers)
    const clock: ClockProps = { at: now, seconds: (length === null ? spent : Math.max(0, length - spent)) / 1000, isDown: length !== null, isRunning }

    return (
      <Box {...FRAME} gap={1} alignItems="center" justifyContent="space-between">
        <Box gap={1} alignItems="center" flexShrink={1} minWidth={0}>
          <Box gap={1} alignItems="center" flexShrink={0}>
            <Text color={ACCENTS[phase]}>{isAsked ? '5 minutes done. Keep going?' : nameOf({ ...timer, isRunning: true })}</Text>
            {!isAsked && <Client key="clock" module="./clock.tsx" props={clock} />}
          </Box>
          {working > 0 && <Box key="helpers" flexShrink={0}><Text>{describeHelpers(working)}</Text></Box>}
          {task && !isAsked && <Text dimColor wrap="truncate-end">{task.name}</Text>}
        </Box>
        <Box gap={1} flexShrink={0}>
          <Button key="toggle" label={actionOf(timer)} onPress={() => catchUp($, toggle)} />
          {isOn && phase !== 'focus' && <Button key="skip" label="Skip" onPress={() => catchUp($, skip)} />}
          {isOn && <Button key="stop" label={isAsked ? 'Stop' : 'End'} onPress={() => catchUp($, stop)} />}
          {!isOn && <Button key="hide" label="Hide" onPress={() => catchUp($, now => ({ ...now, isPinned: false }))} />}
          <Button key="open" label="More" onPress={() => openCard($, 'focus')} />
        </Box>
      </Box>
    )
  })

  // A gust of wind goes through the scene with each message of the person's, be it
  // words or an image, and a ripple crosses the lake. The words are not looked at.
  // The last image is held in memory, as this is the only time a mod can have it,
  // in case they want it as their wallpaper; it is never written down or sent.
  on('prompt.submit', async ($, e, next) => {
    if (!e.isMeta && OWN.includes(e.origin.kind)) {
      await update($, sent, was => 1 - was)
      const image = e.attachments?.findLast(({ type }) => type === 'image')
      if (image?.id !== undefined) attached = (await readAttached($, image.id, image.filename)) ?? attached
    }

    return next(e)
  })

  // A boat for each helper agent. The count waits for nothing and holds nothing
  // up, and is taken again a little later, when the list has settled.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) void showSign($, 'working', true)
    else {
      void countHelpers($)
      $.clock.after(2000, () => countHelpers($))
    }

    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      void showSign($, 'working', false)
      if (e.reason === 'answer') void showSign($, 'done')
    } else {
      void countHelpers($, e.agentId)
      $.clock.after(2000, () => countHelpers($))
    }

    return next(e)
  })

  // Claude's own tool for the wallpaper. It changes only what the card changes too, so
  // it needs no asking, but for a file that Claude names: that is theirs to allow.
  on('tool.check', { tool: TOOL_NAME }, async ($, e, next) => {
    const verdict = await next(e)
    const isFile = (e.input as { path?: unknown } | undefined)?.path !== undefined

    return verdict.decision === 'ask' && !isFile ? { decision: 'allow' as const, reason: 'It only changes the wallpaper.' } : verdict
  })
  on('tool.run', { tool: TOOL_NAME }, async ($, e) => {
    try {
      const { text, look } = await serve($, e)

      return {
        result: text,
        content: [{ type: 'text', text }, ...(look === undefined ? [] : [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: look } }])],
      }
    } catch (error) {
      return { deny: error instanceof Error ? error.message : 'The wallpaper could not be changed.' }
    }
  })

  // The lake answers what goes on. Nothing here waits, changes or keeps a thing:
  // only which tool it was, and whether it failed, is looked at.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    void showTool($, e.tool, result.isError === true)

    return result
  })
  on('session.compact', async ($, e, next) => {
    if (e.agentId !== undefined || e.trigger === 'precompute') return next(e)
    void showSign($, 'mist', true)

    try {
      return await next(e)
    } finally {
      void clearMist($)
    }
  })
  // That something was typed, never what.
  on('prompt.edit', ($, e, next) => {
    if (e.inputText !== '') void showSign($, 'typing')

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    // Another mod's backdrop is left alone.
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.scene !== SCENE) {
      return next(e)
    }

    const table = $.ui.resolve(e)
    const { Svg } = table
    const current = await read($, settings)
    const { choice, followsClock, moves, pictures, weather } = current
    const here = await read($, local)
    const report = weather === 'local' ? here.report : undefined
    const falls: Drawn = weather === 'local' ? (report?.falling ?? 'none') : weather
    const over = falls === 'none' ? '' : `, with ${falls}`
    const now = bySun(await read($, minute), report?.sun)
    const all = await readSigns($)
    const { current: sitting, now: moment } = await readFocus($)
    const { timer, days } = sitting
    const isFocusing = timer.phase === 'focus' && timer.isRunning
    // To the minute, so the lake is not drawn anew more often than that.
    const part = isFocusing ? Math.floor(elapsed(timer, moment) / 60_000) * 60_000 / (timer.length ?? OPEN_ROUND) : undefined
    // One round more, in any session, and there are fireworks.
    const rounds = Object.values(days).reduce((sum, day) => sum + day.rounds, 0)
    // Or when Claude shows what a finished round looks like.
    const isRoundOdd = (rounds % 2 === 1) !== has(all, 'fireworks')
    const cues = FALLING[falls] + (all % SIGNS.fireworks) + (all % SIGNS.mist >= SIGNS.typing ? SIGNS.typing : 0) + (isFocusing ? SIGNS.calm : 0) + (isRoundOdd ? SIGNS.fireworks : 0)
    const saved = choice === LAKE ? undefined : await readPicture($, choice)

    if (saved !== undefined) {
      const own = pictures.find(picture => picture.id === choice)
      const name = own?.name ?? 'Your picture'
      const how = weatherAsOf(own ?? {}, saved.parts)
      // Lights that float about are out of place nowhere, so only what falls becomes light.
      const isLight = how === 'light' && (falls === 'rain' || falls === 'snow')
      const fall: Drawn = isLight || how === 'none' ? 'none' : falls
      const over = isLight ? `, in the light of ${falls}` : fall === 'none' ? '' : `, with ${fall}`
      const light = lightFor(own ?? {}, saved, followsClock ? now : undefined, isLight ? falls : undefined)
      // Rain or snow drawn over it needs some of the room.
      const drawn = drawPicture(saved.full, light, undefined, fall === 'none' ? ROOM : ROOM - 2 * addWeather(drawPicture({ ...saved.full, soft: undefined, shapes: [] }), fall).length)

      if (!moves) return <Svg source={holdStill(addWeather(drawn, fall))} alt={name + over} />
      if (e.surface === 'desktop') {
        const { Shader } = table
        const { moving, line } = moveOf(own ?? {}, saved.parts)

        const { width, height } = saved.full
        // Without water the line is out of sight, under everything; without a shape, only the view moves.
        const lane = { line: hasWater(moving) ? line : 1, lamps: darknessOf(light, saved.parts), aspect: moving === 'camera' ? 0 : Math.min(6, width / height) }
        const shown = packEffects(own?.effects, { signs: all, isSentOdd: (await read($, sent)) === 1, isRoundOdd, isFocusing, look: numberLook(choice, own?.effects) })

        return (
          <Shader module="./own.ts" values={{ ...lightOf(saved.parts, light), ...lane, cues: FALLING[fall] + shown.cues, sent: shown.sent }}>
            <Svg source={moving === 'camera' ? drawn : drawLiving(saved, own ?? {}, light)} alt={moving === 'camera' ? name + over : `${name}, moving${over}`} />
          </Shader>
        )
      }

      return <Svg source={addWeather(drawn, fall)} alt={name + over} isInteractive={fall !== 'none'} />
    }
    // Held still, the lake stays at sunset, the hour it was painted in.
    const at = followsClock ? now : 18 * 60
    const boats = Math.min(await read($, helpers), MOST_BOATS)
    const lake = describeSky(at) + (boats > 0 ? `, with a boat for each helper at work (${boats})` : '') + over

    if (!moves) return <Svg source={holdStill(addWeather(addBoats(drawSky(at, 0, false, part), boats), falls))} alt={lake} />
    // The lake plays live on the graphics card, weather and all. Where that can't
    // be, the drawing under it shows alone, with the slow motion of its own.
    if (e.surface === 'desktop') {
      const { Shader } = table

      return (
        <Shader module="./live.ts" values={{ ...lightNow(at, all), cues, sent: await read($, sent), boats }}>
          <Svg source={drawSky(at, 0, true, part)} alt={lake} isInteractive />
        </Shader>
      )
    }
    const since = Math.floor((await $.clock.now()) / 1000) % ROUND_SECONDS

    return <Svg source={addWeather(addBoats(drawSky(at, since, false, part), boats), falls)} alt={lake} isInteractive />
  })
}
