import { expect, test } from 'claude-code/testing'

import { moveOf, offered } from './picture'
import { BACKDROP, openCard, START, world } from './test-world'

test('an image is chosen, previewed, applied, then removed', async ($, on) => {
  const { files, settings, clock } = world(on, ['C:\\Photos\\Đà Lạt morning.jpg'])
  await $.session.start(START)
  const panel = await openCard($, 'background')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })

  await panel.press({ key: 'choose' })
  await clock.settle()
  expect(await panel.find({ type: 'Text', text: /New: Đà Lạt morning/ })).toBeDefined()
  // Nothing changes behind the chat until it is applied.
  expect(settings().choice).toBe('lake')
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/mountain lake/)

  await panel.press({ key: 'apply' })
  const { id } = settings().pictures[0]
  expect(settings().choice).toBe(id)
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/Đà Lạt morning/)
  expect(await panel.find({ key: 'apply' })).toBeUndefined()

  await panel.press({ key: 'use-lake' })
  expect(settings().choice).toBe('lake')
  await panel.press({ key: `use-${id}` })
  expect(settings().choice).toBe(id)
  await panel.press({ key: `remove-${id}` })
  expect(settings()).toEqual({ choice: 'lake', tint: 'balanced', weather: 'none', sound: 'none', followsClock: true, moves: true, pictures: [] })
  expect([...files.keys()]).toEqual(['C:/Users/sam/.claude/mindscape/settings.json'])
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/mountain lake/)
})

test('the gallery marks the background in use, and pressing it again changes nothing', async ($, on) => {
  const { files, settings } = world(on)
  const folder = 'C:/Users/sam/.claude/mindscape'
  const names = ['Beach', 'City', 'Forest']
  const picture = JSON.stringify({ full: { width: 60, height: 100, shapes: [] }, thumb: { width: 60, height: 100, shapes: [] } })
  names.forEach((_, i) => files.set(`${folder}/p${i}.json`, picture))
  files.set(`${folder}/settings.json`, JSON.stringify({ choice: 'p1', tint: 'clear', weather: 'none', sound: 'none', followsClock: true, moves: true, pictures: names.map((name, i) => ({ id: `p${i}`, name })) }))
  await $.session.start(START)
  const panel = await openCard($, 'background')

  for (const name of ['Mountain lake', ...names]) expect(await panel.find({ type: 'Text', text: name })).toBeDefined()
  expect(JSON.stringify(await panel.find({ key: 'use-p1' }))).toMatch(/City, in use/)
  expect(JSON.stringify(await panel.find({ key: 'use-p0' }))).toMatch(/Use Beach/)
  expect(await panel.find({ key: 'remove-lake' })).toBeUndefined()

  const before = settings()
  await panel.press({ key: 'use-p1' })
  expect(settings()).toEqual(before)
  await panel.press({ key: 'use-p2' })
  expect(settings()).toEqual({ ...before, choice: 'p2' })
  expect(JSON.stringify(await panel.find({ key: 'use-p2' }))).toMatch(/Forest, in use/)
})

test('a new image can be discarded, and closing the file window changes nothing', async ($, on) => {
  const { files, settings, clock } = world(on, [undefined, 'C:\\a.png'])
  await $.session.start(START)
  const panel = await openCard($, 'background')

  await panel.press({ key: 'choose' })
  await clock.settle()
  expect(files.size).toBe(0)
  expect(await panel.find({ key: 'choose' })).toBeDefined()

  await panel.press({ key: 'choose' })
  await clock.settle()
  await panel.press({ key: 'discard' })
  expect(settings().pictures).toEqual([])
  expect(files.size).toBe(1)
})

test('a file that is no image says so, and the panel stays usable', async ($, on) => {
  const { files, clock } = world(on, ['C:\\notes.txt'], { exitCode: 1, stdout: '', isEndless: false })
  await $.session.start(START)
  const panel = await openCard($, 'background')

  await panel.press({ key: 'choose' })
  await clock.settle()
  expect(await panel.find({ type: 'Text', text: /could not read that file/ })).toBeDefined()
  expect(await panel.find({ key: 'choose' })).toBeDefined()
  expect(files.size).toBe(0)
})

test('the tint and the clock switch are saved and drawn', async ($, on) => {
  const { themes, settings, clock } = world(on)
  await $.session.start(START)
  const panel = await openCard($, 'settings')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })

  await panel.select({ key: 'tint', value: 'strong' })
  await clock.settle()
  expect(settings().tint).toBe('strong')
  expect(themes.at(-1)).toEqual({ scene: 'mindscape', glass: { blur: 0, tint: '#0a1026', opacity: 0.9 } })

  await panel.press({ key: 'clock' })
  expect(settings().followsClock).toBe(false)
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/Sunset/)
})

test('motion is switched off and on, for the lake and for a picture, and is remembered', async ($, on) => {
  const { files, settings, clock } = world(on)
  files.set('C:/Users/sam/.claude/mindscape/p1.json', JSON.stringify({ full: { width: 60, height: 100, shapes: [] }, thumb: { width: 60, height: 100, shapes: [] } }))
  // Saved by a version from before there was a switch: it moves.
  files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'lake', tint: 'clear', weather: 'rain', followsClock: true, pictures: [{ id: 'p1', name: 'Beach' }] }))
  await $.session.start(START)
  const panel = await openCard($, 'background')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })

  for (const choice of ['lake', 'p1']) {
    if (settings().choice !== choice) {
      await panel.press({ key: 'tab-background' })
      await panel.press({ key: `use-${choice}` })
    }
    await panel.press({ key: 'tab-settings' })
    expect(await backdrop.find({ type: 'Shader' })).toBeDefined()

    await panel.press({ key: 'motion' })
    await clock.settle()
    expect(settings().moves).toBe(false)
    expect(await backdrop.find({ type: 'Shader' })).toBe(undefined)
    const still = JSON.stringify(await backdrop.find({ type: 'Svg' }))
    // Over a picture without open sky, rain is only in the light.
    expect(still).toMatch(choice === 'lake' ? /with rain/ : /in the light of rain/)
    expect(/w-fall/.test(still)).toBe(choice === 'lake')
    expect(still).toMatch(/animation:none!important}<\/style><\/svg>/)

    await panel.press({ key: 'motion' })
    await clock.settle()
    expect(settings().moves).toBe(true)
  }
})

test('weather is chosen, saved and drawn over any background, then cleared', async ($, on) => {
  const { files, settings, clock } = world(on)
  files.set('C:/Users/sam/.claude/mindscape/p1.json', JSON.stringify({ full: { width: 60, height: 100, shapes: [] }, thumb: { width: 60, height: 100, shapes: [] } }))
  // Saved by a version from before there was weather.
  files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'lake', tint: 'clear', followsClock: true, pictures: [{ id: 'p1', name: 'Beach', weatherAs: 'falls' }] }))
  await $.session.start(START)
  const panel = await openCard($, 'background')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const drawn = async () => JSON.stringify(await backdrop.find({ type: 'Svg' }))
  expect(await drawn()).not.toMatch(/w-fall/)

  for (const choice of ['lake', 'p1']) {
    if (settings().choice !== choice) {
      await panel.press({ key: 'tab-background' })
      await panel.press({ key: `use-${choice}` })
    }
    await panel.press({ key: 'tab-settings' })

    for (const [value, words] of [['rain', /with rain/], ['snow', /with snow/], ['fireflies', /with fireflies/]] as const) {
      await panel.select({ key: 'weather', value })
      await clock.settle()
      expect(settings()).toEqual({ choice, tint: 'clear', weather: value, sound: 'none', followsClock: true, moves: true, pictures: [{ id: 'p1', name: 'Beach', weatherAs: 'falls' }] })
      expect(await drawn()).toMatch(words)
    }
  }
  await panel.select({ key: 'weather', value: 'none' })
  await clock.settle()
  expect(await drawn()).not.toMatch(/with |w-glow/)
})

test('a reload in the middle of adding brings the button back', async ($, on) => {
  const { clock } = world(on, ['C:\\a.png'], { exitCode: 0, stdout: '', isEndless: true })
  await $.session.start(START)
  const panel = await openCard($, 'background')
  void panel.press({ key: 'choose' })
  await clock.settle()
  expect(await panel.find({ type: 'Text', text: /Redrawing/ })).toBeDefined()
  expect(await panel.find({ key: 'choose' })).toBeUndefined()

  await $.session.start(START)
  expect(await panel.find({ key: 'choose' })).toBeDefined()
})

test('a gallery of many pictures shows one row at a time, and stays in range as pictures go', async ($, on) => {
  const { files } = world(on)
  const folder = 'C:/Users/sam/.claude/mindscape'
  const ids = ['p1', 'p2', 'p3', 'p4']
  ids.forEach(id => files.set(`${folder}/${id}.json`, JSON.stringify({ full: { width: 60, height: 100, shapes: [] }, thumb: { width: 60, height: 100, shapes: [] } })))
  files.set(`${folder}/settings.json`, JSON.stringify({ choice: 'lake', tint: 'clear', weather: 'none', followsClock: true, pictures: ids.map(id => ({ id, name: id })) }))
  await $.session.start(START)
  const panel = await openCard($, 'background')
  const shown = async () => (await panel.findAll({ type: 'Button' })).map(({ key }) => key).filter(key => key?.startsWith('use-'))

  expect(await shown()).toEqual(['use-lake', 'use-p1', 'use-p2', 'use-p3'])
  expect(await panel.find({ key: 'gallery-back' })).toBeUndefined()
  await panel.press({ key: 'gallery-next' })
  expect(await shown()).toEqual(['use-p4'])
  expect(await panel.find({ key: 'gallery-next' })).toBeUndefined()
  // Its last picture gone, that row is too.
  await panel.press({ key: 'remove-p4' })
  expect(await shown()).toEqual(['use-lake', 'use-p1', 'use-p2', 'use-p3'])
  expect(await panel.find({ key: 'gallery-next' })).toBeUndefined()
})

test('every overlay choice is drawn, saved, and kept by the next session', async ($, on) => {
  const { clock, files, themes } = world(on)
  await $.session.start(START)
  const panel = await openCard($, 'settings')
  for (const [value, opacity] of [['none', 0], ['faint', 0.2], ['light', 0.35], ['half', 0.5], ['clear', 0.68], ['balanced', 0.8], ['strong', 0.9]] as const) {
    await panel.select({ key: 'tint', value })
    await clock.settle()
    expect(JSON.parse(files.get('C:/Users/sam/.claude/mindscape/settings.json')!).tint).toBe(value)
    await $.session.start(START)
    expect(themes.at(-1)).toEqual({ scene: 'mindscape', glass: { blur: 0, tint: '#0a1026', opacity } })
  }
})

const FOUND = {
  full: { width: 100, height: 60, shapes: [['#3c8cdc', 'M0 0l100 0 0 60-100 0z']] },
  thumb: { width: 100, height: 60, shapes: [] },
  parts: { sky: 'M0 0l100 0 0 20-100 0z', water: 'M0 40l100 0 0 20-100 0z', line: 0.66, light: '#88aacc' },
}

test('what moves in a picture is chosen in its preview, and changed later in the settings', async ($, on) => {
  const { settings, clock } = world(on, ['C:\\lake.png'], { exitCode: 0, stdout: JSON.stringify(FOUND), isEndless: false })
  await $.session.start(START)
  const panel = await openCard($, 'background')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const played = async () => (await backdrop.find({ type: 'Shader' }))!.props as { module: string; values: Record<string, number> }

  await panel.press({ key: 'choose' })
  await clock.settle()
  // What was found by color may be wrong, so only the view moves until more is chosen.
  expect((await panel.find({ key: 'moving' }))!.props.value).toBe('camera')
  expect(JSON.stringify(await panel.find({ type: 'Svg' }))).not.toMatch(/#3f7bff/)
  await panel.select({ key: 'moving', value: 'both' })
  await clock.settle()
  expect(JSON.stringify(await panel.find({ type: 'Svg' }))).toMatch(/#3f7bff/)
  await panel.press({ key: 'apply' })
  expect((await played()).module).toBe('hooks/own.ts')
  expect((await played()).values.line).toBe(FOUND.parts.line)
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/mask=/)

  await panel.press({ key: 'tab-settings' })
  await panel.select({ key: 'moving', value: 'sky' })
  await clock.settle()
  expect(settings().pictures[0].moving).toBe('sky')
  expect((await played()).values.line).toBe(1)

  await panel.select({ key: 'moving', value: 'camera' })
  await clock.settle()
  expect((await played()).module).toBe('hooks/own.ts')
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).not.toMatch(/mask=/)
})

test('a picture without sky or water moves as a slow camera, and offers no choice', async ($, on) => {
  const { clock } = world(on, ['C:\\cat.png'])
  await $.session.start(START)
  const panel = await openCard($, 'background')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })

  await panel.press({ key: 'choose' })
  await clock.settle()
  expect(await panel.find({ key: 'moving' })).toBeUndefined()
  await panel.press({ key: 'apply' })
  expect((await backdrop.find({ type: 'Shader' }))!.props.module).toBe('hooks/own.ts')
})

test('a saved choice or outline that makes no sense is left out', async ($, on) => {
  const { files } = world(on)
  files.set('C:/Users/sam/.claude/mindscape/p1.json', JSON.stringify({ ...FOUND, parts: { ...FOUND.parts, sky: '"/><script>' } }))
  files.set('C:/Users/sam/.claude/mindscape/p2.json', JSON.stringify(FOUND))
  files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'p2', pictures: [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B', moving: 'dance', line: 7 }] }))
  await $.session.start(START)
  const panel = await openCard($, 'background')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const played = async () => (await backdrop.find({ type: 'Shader' }))!.props as { module: string; values: Record<string, number> }

  expect((await played()).module).toBe('hooks/own.ts')
  // Not 'dance', so only the view moves.
  expect((await played()).values.aspect).toBe(0)
  await panel.press({ key: 'use-p1' })
  expect((await played()).module).toBe('hooks/own.ts')
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).not.toMatch(/script/)
})

test('water is offered only with a plain shore, or where Claude has chosen it', () => {
  const parts = { sky: 'M0 0z', water: 'M0 0z', line: 0, light: '#88aacc' }

  // A street, taken for water by its color.
  expect(offered({}, parts)).toEqual(['sky', 'camera'])
  expect(offered({ moving: 'both' }, parts)).toEqual(['both', 'sky', 'camera'])
  expect(offered({}, { ...parts, line: 0.6 })).toEqual(['both', 'sky', 'water', 'camera'])
  expect(moveOf({}, { ...parts, line: 0.6 }).moving).toBe('camera')
})

test('weather only changes the light of a picture without open sky, until it is told to fall', async ($, on) => {
  const { files, settings, clock } = world(on)
  files.set('C:/Users/sam/.claude/mindscape/p1.json', JSON.stringify(FOUND))
  files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'p1', weather: 'none', followsClock: false, pictures: [{ id: 'p1', name: 'Cat' }] }))
  await $.session.start(START)
  const panel = await openCard($, 'settings')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const falls = async () => ((await backdrop.find({ type: 'Shader' }))!.props.values as { cues: number }).cues % 4
  const drawn = async () => String((await backdrop.find({ type: 'Svg' }))!.props.source)
  const dry = await drawn()
  expect(await panel.find({ key: 'weather-as' })).toBeUndefined()

  await panel.select({ key: 'weather', value: 'rain' })
  await clock.settle()
  expect((await panel.find({ key: 'weather-as' }))!.props.value).toBe('light')
  expect(await falls()).toBe(0)
  const wet = await drawn()
  expect(wet).not.toBe(dry)

  await panel.select({ key: 'weather-as', value: 'falls' })
  await clock.settle()
  expect(settings().pictures[0].weatherAs).toBe('falls')
  expect(await falls()).toBe(1)
  expect(await drawn()).toBe(dry)
  await panel.select({ key: 'weather-as', value: 'none' })
  await clock.settle()
  expect(await falls()).toBe(0)
  expect(await drawn()).toBe(dry)

  // Lights that float about suit a picture of anything.
  await panel.select({ key: 'weather-as', value: 'light' })
  await panel.select({ key: 'weather', value: 'fireflies' })
  await clock.settle()
  expect(await falls()).toBe(3)

  // Under an open sky that moves, rain comes down.
  await panel.select({ key: 'weather', value: 'rain' })
  files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'p1', weather: 'rain', followsClock: false, pictures: [{ id: 'p1', name: 'Hills', moving: 'sky' }] }))
  await $.session.start(START)
  expect(await falls()).toBe(1)
})
