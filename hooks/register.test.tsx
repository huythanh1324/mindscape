import { expect, test } from 'claude-code/testing'
import type { AgentInfo } from 'claude-code'

import { addBoats } from './boats'
import { moveFrom, MOVEMENTS, ROUND_SECONDS } from './motion'
import { drawLiving, drawPicture, type Saved } from './picture'
import { drawSky, lightAt } from './sky'
import { BACKDROP, mountRow, run, START, world } from './test-world'
import { addWeather } from './weather'

for (const [hour, words] of [[1, /starry night/], [7, /Sunrise/], [12, /clear day/], [18, /Sunset/]] as const) {
  test(`at ${hour}:00 the lake is drawn for that hour, on both surfaces`, async ($, on) => {
    world(on, [], undefined, hour)
    await $.session.start(START)

    for (const surface of ['desktop', 'mobile'] as const) {
      const ui = await $.ui.mount({ ...BACKDROP, surface })
      expect(JSON.stringify(await ui.find({ type: 'Svg' }))).toMatch(words)
      await ui.unmount()
    }
  })
}

test('the lake moves on as the clock does', async ($, on) => {
  const { clock } = world(on, [], undefined, 16)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  expect(JSON.stringify(await ui.find({ type: 'Svg' }))).toMatch(/clear day/)
  await clock.advance(31 * 60_000)
  expect(JSON.stringify(await ui.find({ type: 'Svg' }))).toMatch(/Sunset/)
})

test('a change made in another session arrives within a minute', async ($, on) => {
  const { files, clock, themes } = world(on)
  await $.session.start(START)
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'lake', tint: 'clear', followsClock: false, pictures: [] }))
  await clock.advance(61_000)

  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/Sunset/)
  expect(themes.at(-1)).toEqual({ scene: 'mindscape', glass: { blur: 0, tint: '#0a1026', opacity: 0.68 } })
})

test('damaged settings and a missing picture fall back to the lake', async ($, on) => {
  const { files, clock } = world(on)
  files.set('C:/Users/sam/.claude/mindscape/settings.json', '{"choice":')
  await $.session.start(START)
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/mountain lake/)

  files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'pgone', pictures: [{ id: 'pgone', name: 'Gone' }] }))
  await clock.advance(61_000)
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/mountain lake/)
})

test('a refused command leaves the backdrop standing', async ($, on) => {
  const { themes } = world(on, [], undefined, 12, true)
  await $.session.start(START)

  expect(themes.length).toBe(1)
})

for (const columns of [90, 50]) {
  test(`/mindscape-wallpaper opens the card at ${columns} columns, its tabs work, and it closes`, async ($, on) => {
    const { closed } = world(on)
    await $.session.start(START)
    // The side panel of an earlier version goes away by itself.
    expect(closed).toEqual(['background'])
    const row = await mountRow($, columns)
    expect(await row.find({ type: 'Button' })).toBeUndefined()
    expect((await run($, 'mindscape-wallpaper')).text).toBe('Background card opened above the message box.')
    expect(await row.find({ key: 'use-lake' })).toBeDefined()
    await row.press({ key: 'tab-focus' })
    expect(await row.find({ key: 'small' })).toBeDefined()
    await row.press({ key: 'tab-music' })
    expect(await row.find({ key: 'sound' })).toBeDefined()
    await row.press({ key: 'close' })
    expect(await row.find({ type: 'Button' })).toBeUndefined()
  })
}

test('every step of the day draws a whole lake', () => {
  for (let minute = 0; minute < 1440; minute += 5) {
    for (const isLive of [false, true]) {
      const svg = drawSky(minute, ROUND_SECONDS - 1, isLive)

      expect(svg).not.toMatch(/NaN|undefined/)
      expect(svg.length).toBeLessThan(110_000)
    }
    for (const value of Object.values(lightAt(minute))) expect(value >= 0 && value <= 1).toBe(true)
  }
})

test('the lake plays live on the desktop, and is a plain drawing on a phone', async ($, on) => {
  world(on)
  await $.session.start(START)
  const desktop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const mobile = await $.ui.mount({ ...BACKDROP, surface: 'mobile' })
  const live = await desktop.find({ type: 'Shader' })

  expect(live?.props.module).toMatch(/live\.ts/)
  expect(live?.props.values).toMatchObject({ cues: 0, sent: 0 })
  expect(await mobile.find({ type: 'Shader' })).toBe(undefined)
  expect(JSON.stringify(await mobile.find({ type: 'Svg' }))).toMatch(/mountain lake/)
})

test('the live lake can always be told from a picture, which has no light of its own', () => {
  for (let minute = 0; minute < 1440; minute += 5) {
    const { red, green, blue } = lightAt(minute)

    expect(red + green + blue).toBeGreaterThan(0.1)
  }
})

test('a gust blows when the person sends a message, and only then', async ($, on) => {
  world(on)
  await $.session.start(START)
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const gust = async () => ((await backdrop.find({ type: 'Shader' }))?.props.values as { sent: number }).sent
  await $.prompt.submit({ text: 'hello', origin: { kind: 'sdk' }, wait: false })
  expect(await gust()).toBe(1)
  await $.prompt.submit({ text: 'again', origin: { kind: 'composer' }, wait: false })
  expect(await gust()).toBe(0)
  // An image alone comes with no words.
  await $.prompt.submit({ text: '', origin: { kind: 'sdk' }, wait: false })
  expect(await gust()).toBe(1)
  await $.prompt.submit({ text: 'from a mod', origin: { kind: 'plugin', name: 'other' }, wait: false })
  expect(await gust()).toBe(1)
})

test('a scene drawn again carries on where it was', () => {
  for (const { name, seconds, sways } of MOVEMENTS) {
    const rounds = ROUND_SECONDS / (sways ? seconds * 2 : seconds)

    expect([name, Number.isInteger(rounds)]).toEqual([name, true])
  }
  expect(moveFrom(100)).toContain('.c{animation:c 50s ease-in-out infinite alternate -120s}')
  expect(moveFrom(0)).toContain('prefers-reduced-motion')
})

test('every moving part of the lake has a movement, and every movement a part', () => {
  const drawn = [6.5, 13, 18.5, 0].map(hour => drawSky(hour * 60)).join('')
  const used = new Set([...drawn.matchAll(/class="([^"]+)"/g)].flatMap(([, names]) => names!.split(' ')))
  used.delete('t0')

  expect([...used].sort()).toEqual(MOVEMENTS.map(({ name }) => name).sort())
})

test('weather fits over the fullest background, whatever its shape', () => {
  for (const [width, height] of [[1920, 1080], [1920, 128], [1080, 1920], [64, 64]]) {
    const full = `<svg viewBox="0 0 ${width} ${height}">${'x'.repeat(100_000)}</svg>`

    for (const weather of ['rain', 'snow', 'fireflies'] as const) {
      const svg = addWeather(full, weather)

      expect(svg).not.toMatch(/NaN|undefined|Infinity/)
      expect(svg.length).toBeLessThan(125_000)
    }
  }
})

test('a boat comes for each helper at work and leaves with it, and the timer row has the number', async ($, on) => {
  const { agents, clock } = world(on)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start(START)
  await run($, 'mindscape')
  await run($, 'mindscape')
  const row = await mountRow($)
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const boats = async () => ((await backdrop.find({ type: 'Shader' }))?.props.values as { boats: number }).boats
  const words = async () => /\d+ helpers?/.exec(JSON.stringify(await row.find({ key: 'helpers' })) ?? '')?.[0]
  const start = async (id: string) => {
    agents.push({ id, description: 'Look', type: 'Explore', status: 'running' } as AgentInfo)
    await $.turn.start({ text: '', turnId: `t-${id}`, agentId: id })
    await clock.advance(2100)
  }
  expect(await boats()).toBe(0)
  expect(await words()).toBeUndefined()
  await start('a')
  expect([await boats(), await words()]).toEqual([1, '1 helper'])
  for (const id of ['b', 'c', 'd', 'e', 'f', 'g', 'h']) await start(id)
  // The lake holds six; the row tells them all.
  expect([await boats(), await words()]).toEqual([6, '8 helpers'])
  await $.turn.complete({ turnId: 't-a', agentId: 'a', reason: 'answer', text: '', durationMs: 1 } as never)
  expect(await words()).toBe('7 helpers')
  agents.length = 0
  await clock.advance(61_000)
  expect([await boats(), await words()]).toEqual([0, undefined])
})

test('with motion off the boats are in the drawing, no more than six', () => {
  const bare = drawSky(720)

  expect(addBoats(bare, 0)).toBe(bare)
  for (const [count, drawn] of [[2, 2], [9, 6]] as const) {
    const svg = addBoats(bare, count)
    expect(svg.split('#7a3f2a').length - 1).toBe(drawn * 2)
    expect(svg.length).toBeLessThan(112_000)
    expect(svg).not.toMatch(/NaN|undefined/)
  }
})

test('a picture with too much detail for its stars or rain loses only its finest', async () => {
  const shapes = Array.from({ length: 200 }, (_, i) => [`#${(i + 16).toString(16).padStart(6, '0')}`, `M0 0l${'1 1'.repeat(200)}z`] as const)
  const parts = { sky: 'M0 0l9 0 0 9z', water: '', line: 0, light: '#8090a0' }
  const saved: Saved = { full: { width: 1920, height: 1080, cell: 48, soft: [['#112233', 'M0 0h44v1h-44z']], shapes }, thumb: { width: 1, height: 1, shapes: [] }, parts }

  for (const svg of [drawPicture(saved.full), drawLiving(saved, { moving: 'sky' }, { minute: 1380, much: 1 })]) {
    expect(svg.length).toBeLessThan(131_072)
    expect(svg.length).toBeGreaterThan(110_000)
    expect(svg).toContain('feGaussianBlur')
  }
  expect(drawPicture(saved.full)).toContain('#000010')
  expect(drawPicture(saved.full)).not.toContain('#0000d7')

  const few = { ...saved.full, shapes: shapes.slice(0, 20) }
  expect(drawPicture(few).match(/M0 0l/g)).toHaveLength(20)
  // A picture redrawn before there were smooth colors stays as it was.
  expect(drawPicture({ width: 1920, height: 1080, shapes: shapes.slice(0, 2) })).not.toContain('filter')
})
