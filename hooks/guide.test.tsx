import { expect, test } from 'claude-code/testing'

import type { Own } from '../types'
import { packEffects } from './effects'
import { TOOL_NAME } from './guide'
import { lightFor } from './picture'
import { BACKDROP, openCard, START, world } from './test-world'

const FOUND = {
  full: { width: 100, height: 60, shapes: [['#3c8cdc', 'M0 0l100 0 0 60-100 0z']] },
  thumb: { width: 100, height: 60, shapes: [] },
  parts: { sky: 'M0 0l100 0 0 20-100 0z', water: 'M0 40l100 0 0 20-100 0z', line: 0.66, light: '#88aacc' },
  look: 'AAAA',
}
const image = { exitCode: 0, stdout: JSON.stringify(FOUND), isEndless: false }
const NOTHING = { signs: 0, isSentOdd: false, isRoundOdd: false, isFocusing: false, look: 0 }

test('a picture picked in the card is handed to Claude in the chat, once', async ($, on) => {
  const { said, settings, clock } = world(on, ['C:\\Photos\\street.png'], image)
  await $.session.start(START)
  const panel = await openCard($, 'background')
  await panel.press({ key: 'choose' })
  await clock.settle()

  expect(said.length).toBe(1)
  expect(said[0]).toMatch(/street/)
  expect(said[0]).toMatch(new RegExp(settings().pictures[0].id))
})

test('a window that is closed again says nothing in the chat', async ($, on) => {
  const { said, clock } = world(on, [undefined], image)
  await $.session.start(START)
  const panel = await openCard($, 'background')
  await panel.press({ key: 'choose' })
  await clock.settle()
  expect(said).toEqual([])
})

test('Claude adds a file, sees it, is told how to guide, and applies the look chosen', async ($, on) => {
  const { settings, clock } = world(on, [], image)
  await $.session.start(START)
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const ask = (input: Record<string, unknown>) => $.tool.run({ tool: TOOL_NAME, tool_use_id: 't', ...input } as never)

  const added = await ask({ action: 'add', path: 'C:\\Photos\\IMG_2041.png', name: 'night  street' })
  expect(added.content?.map(({ type }) => type)).toEqual(['text', 'image'])
  expect(String(added.result)).toMatch(/AskUserQuestion/)
  expect(String(added.result)).toMatch(/can be of anything/)
  // Nothing is used before they have chosen.
  expect(settings().choice).toBe('lake')

  const effects = { sent: 'wind', wind: 'sparks', done: 'fireworks', edit: 'none', search: 'glow', round: 'star', working: 'none', failed: 'none' }
  await ask({ action: 'set', moves: 'both', waterline: 0.7, daylight: 'none', effects, weather: 'snow', overlay: 'half', timeOfDay: false })
  await clock.settle()
  const { choice, pictures, weather, tint, followsClock } = settings()
  expect(choice).toBe(pictures[0].id)
  expect(pictures[0]).toEqual({ id: choice, name: 'night street', moving: 'both', line: 0.7, daylight: 'none', effects })
  expect([weather, tint, followsClock]).toEqual(['snow', 'half', false])
  const values = async () => (await backdrop.find({ type: 'Shader' }))!.props.values as Record<string, number>
  expect((await values()).line).toBe(0.7)
  // Sparks on the wind, and snow, which is 2.
  expect((await values()).sent! % 8).toBe(6)
  expect((await values()).cues).toBe(2)

  await ask({ action: 'play', event: 'done' })
  await clock.settle()
  expect((await values()).cues).toBe(2 + 256)
  await ask({ action: 'play', event: 'sent' })
  await clock.settle()
  expect((await values()).sent! % 8).toBe(7)

  // One thing changed later leaves the rest.
  await ask({ action: 'set', effects: { done: 'none' } })
  await clock.settle()
  expect(settings().pictures[0].effects).toEqual({ ...effects, done: 'none' })
  expect((await values()).cues).toBe(2)
})

test('effects belong to their picture: another one, or other effects, are another look, and an event is not', async ($, on) => {
  const { settings, clock } = world(on, [], image)
  await $.session.start(START)
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const ask = async (input: Record<string, unknown>) => {
    await $.tool.run({ tool: TOOL_NAME, tool_use_id: 't', ...input } as never)
    await clock.settle()
  }
  const look = async () => Math.floor(((await backdrop.find({ type: 'Shader' }))!.props.values as Record<string, number>).sent! / 8)

  await ask({ action: 'add', path: 'C:\\Photos\\sea.png' })
  await ask({ action: 'set', effects: { done: 'birds', wind: 'leaves' } })
  await clock.advance(10)
  await ask({ action: 'add', path: 'C:\\Photos\\desert.png' })
  const [sea, desert] = settings().pictures.map(({ id }: Own) => id)
  const first = await look()
  await ask({ action: 'play', event: 'done' })
  await ask({ action: 'play', event: 'sent' })
  expect(await look()).toBe(first)

  await ask({ action: 'set', picture: desert, effects: { done: 'glow', wind: 'sparks' } })
  const second = await look()
  expect(second === first).toBe(false)
  // How it moves has no part in it.
  await ask({ action: 'set', picture: desert, moves: 'sky' })
  expect(await look()).toBe(second)
  await ask({ action: 'set', picture: desert, effects: { done: 'star' } })
  const third = await look()
  expect(third === second).toBe(false)
  await ask({ action: 'set', picture: sea })
  expect((await look()) === third).toBe(false)
})

test('what cannot be done is refused with a reason, and changes nothing', async ($, on) => {
  const { settings } = world(on, [], { exitCode: 0, stdout: JSON.stringify({ full: FOUND.full, thumb: FOUND.thumb }), isEndless: false })
  await $.session.start(START)
  const ask = async (input: Record<string, unknown>) => (await $.tool.run({ tool: TOOL_NAME, tool_use_id: 't', ...input } as never)).deny

  expect(await ask({ action: 'add' })).toMatch(/attach/)
  expect(await ask({ action: 'add', path: '\\\\server\\share\\a.png' })).toMatch(/full path/)
  expect(await ask({ action: 'set', effects: { sent: 'star' } })).toMatch(/mountain lake/)
  expect(await ask({ action: 'set', picture: 'p404' })).toMatch(/no picture/)
  expect(await ask({ action: 'dance' })).toMatch(/no such action/)
  expect(await ask({ action: 'add', path: 'C:\\cat.png' })).toBeUndefined()
  // Neither sky nor water was found in it.
  expect(await ask({ action: 'set', moves: 'water' })).toMatch(/camera/)
  expect(settings().choice).toBe('lake')
})

test('only a file that Claude names has to be allowed', async ($, on) => {
  world(on)
  on('tool.check', () => ({ decision: 'ask' as const }))
  await $.session.start(START)
  const decide = async (input: Record<string, unknown>) => (await $.tool.check({ tool: TOOL_NAME, input })).decision

  expect(await decide({ action: 'add' })).toBe('allow')
  expect(await decide({ action: 'set', effects: { sent: 'glow' } })).toBe('allow')
  expect(await decide({ action: 'add', path: 'C:\\a.png' })).toBe('ask')
})

test('each event changes the effect chosen for it, also one that two events share', () => {
  expect(packEffects(undefined, NOTHING)).toEqual({ cues: 0, sent: 6 })
  expect(packEffects(undefined, { ...NOTHING, isSentOdd: true, signs: 16 })).toEqual({ cues: 512, sent: 7 })
  // An edit shows nothing by itself, and a star where it is chosen.
  expect(packEffects(undefined, { ...NOTHING, signs: 32 }).cues).toBe(0)
  expect(packEffects({ edit: 'star' }, { ...NOTHING, signs: 32 }).cues).toBe(32)
  const shared = { sent: 'glow', done: 'glow' } as const
  expect(packEffects(shared, { ...NOTHING, isSentOdd: true }).cues).toBe(512)
  expect(packEffects(shared, { ...NOTHING, isSentOdd: true, signs: 16 }).cues).toBe(0)
  expect(packEffects({ working: 'none' }, { ...NOTHING, signs: 4 + 128, isFocusing: true }).cues).toBe(8)
})

test('day and night in full are for a moving sky, and anything else changes only a little', () => {
  const at = (color: string, own: Pick<Own, 'moving' | 'daylight'>) => {
    const saved = { ...FOUND, full: { width: 100, height: 60, shapes: [[color, 'M0 0z']] as [string, string][] } }

    return lightFor(own, saved, 0)?.much
  }

  expect(at('#dddddd', { moving: 'sky' })).toBe(1)
  expect(at('#dddddd', {})).toBe(0.4)
  // Where it is dark already it hardly gets darker.
  expect(at('#141428', {})! < 0.1).toBe(true)
  expect(at('#dddddd', { moving: 'sky', daylight: 'none' })).toBeUndefined()
  expect(at('#dddddd', { moving: 'camera', daylight: 'full' })).toBe(1)
})
