import { expect, test } from 'claude-code/testing'

import { newFocus } from './focus'
import { SIGNS } from './signs'
import { BACKDROP, START, world } from './test-world'

type Named = keyof typeof SIGNS

async function open($: any, on: any, before?: (made: ReturnType<typeof world>) => unknown) {
  const made = world(on)
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('prompt.edit', (_: unknown, e: any) => ({ text: e.text + e.inputText, cursor: 1 }))
  on('session.compact', (_: unknown, e: any) => ({ messages: e.messages }))
  await before?.(made)
  await $.session.start(START)
  await made.clock.settle()
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const values = async () => (await backdrop.find({ type: 'Shader' }))?.props.values as Record<string, number>
  const shows = async (sign: Named) => Math.floor((await values()).cues! / SIGNS[sign]) % 2
  const drawing = async () => JSON.stringify(await backdrop.find({ type: 'Svg' }))

  return { ...made, values, shows, drawing }
}

test('a lamp is lit while Claude works, and birds fly at an answer, not at a stop', async ($, on) => {
  const { values, shows, clock } = await open($, on)
  const dark = (await values()).lamps
  await $.turn.start({ text: 'hi', turnId: 't' })
  await clock.settle()
  expect([await shows('working'), (await values()).lamps]).toEqual([1, 0.6])
  await $.turn.complete({ turnId: 't', reason: 'answer', text: '', durationMs: 1 } as never)
  await clock.settle()
  expect([await shows('working'), await shows('done'), (await values()).lamps]).toEqual([0, 1, dark])
  await $.turn.start({ text: 'hi', turnId: 'u' })
  await $.turn.complete({ turnId: 'u', reason: 'interrupt', text: '', durationMs: 1 } as never)
  await clock.settle()
  expect([await shows('working'), await shows('done')]).toEqual([0, 1])
})

test('tools show as a fish, a lantern and a shower, never too often, and keep their results', async ($, on) => {
  const { values, shows, clock } = await open($, on)
  const use = async (tool: string) => {
    const result = await $.tool.call({ tool, input: {} } as never)
    await clock.settle()

    return result as { isError?: boolean; text?: string }
  }
  await use('Edit')
  expect(await shows('fish')).toBe(1)
  await use('Write')
  expect(await shows('fish')).toBe(1)
  await clock.advance(6000)
  await use('Write')
  expect(await shows('fish')).toBe(0)
  await use('WebSearch')
  expect(await shows('lantern')).toBe(1)
  const bright = (await values()).red!
  expect(await use('Bash')).toMatchObject({ isError: true, text: 'failed' })
  expect([await shows('storm'), (await values()).red! < bright]).toEqual([1, true])
  await clock.advance(6100)
  expect([await shows('storm'), (await values()).red]).toEqual([0, bright])
})

test('typing ripples, and a summary brings mist that clears', async ($, on) => {
  const { values, shows, clock } = await open($, on)
  const clear = (await values()).mist
  const typed = (inputText: string) => $.prompt.edit({ origin: { kind: 'composer' }, text: '', cursor: 0, start: 0, end: 0, inputText } as never)
  await typed('')
  await clock.settle()
  expect(await shows('typing')).toBe(0)
  expect(await typed('a')).toMatchObject({ text: 'a' })
  await clock.settle()
  expect(await shows('typing')).toBe(1)
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as never)
  await clock.settle()
  expect((await values()).mist).toBe(1)
  await clock.advance(5100)
  expect((await values()).mist).toBe(clear)
})

test('a round of focus calms the lake and moves the sun across, and its end has fireworks', async ($, on) => {
  const { shows, drawing, clock } = await open($, on, async ({ files, clock }) => {
    const now = await clock.now()
    const focus = newFocus(now)
    files.set('C:/Users/sam/.claude/mindscape/focus.json', JSON.stringify({ ...focus, timer: { ...focus.timer, isRunning: true, since: now } }))
  })
  expect([await shows('calm'), await shows('fireworks')]).toEqual([1, 0])
  const before = await drawing()
  await clock.advance(10 * 60_000)
  expect(await drawing() === before).toBe(false)
  await clock.advance(15 * 60_000 + 1000)
  expect([await shows('calm'), await shows('fireworks')]).toEqual([0, 1])
})
