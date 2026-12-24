import { expect, test } from 'claude-code/testing'

import { bySun } from './local'
import { BACKDROP, openCard, START, world } from './test-world'

const MINUTE = 60_000
const REPORT = 'C:/Users/sam/.claude/mindscape/local-weather.json'

test('nothing is asked for until the person chooses to match', async ($, on) => {
  const { sky, clock } = world(on)
  await $.session.start(START)
  await clock.advance(90 * MINUTE)
  expect(sky.asked).toEqual([])
})

test('local weather is looked up, drawn, kept up to date, and forgotten when turned off', async ($, on) => {
  const { sky, clock, files } = world(on)
  await $.session.start(START)
  const panel = await openCard($, 'settings')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const drawn = async () => JSON.stringify(await backdrop.find({ type: 'Svg' }))

  await panel.select({ key: 'weather', value: 'local' })
  await clock.settle()
  expect(await panel.find({ type: 'Text', text: 'Singapore: rain now.' })).toBeDefined()
  expect(await drawn()).toMatch(/with rain/)
  // The address found is not kept, and the place goes out no finer than a tenth of a degree.
  expect(sky.asked.length).toBe(2)
  expect(sky.asked[1]).toMatch(/latitude=1\.3&longitude=103\.9&/)
  expect(files.get(REPORT)).not.toMatch(/203\.0\.113|1\.28967/)

  sky.code = 73
  await clock.advance(20 * MINUTE)
  expect(sky.asked.length).toBe(2)
  await clock.advance(12 * MINUTE)
  // The place is remembered; only the weather is asked for again.
  expect(sky.asked.length).toBe(3)
  expect(await drawn()).toMatch(/with snow/)

  sky.code = 1
  await clock.advance(32 * MINUTE)
  expect(await drawn()).not.toMatch(/with (rain|snow)/)
  expect(await panel.find({ type: 'Text', text: 'Singapore: no rain or snow now.' })).toBeDefined()

  await panel.select({ key: 'weather', value: 'none' })
  await clock.settle()
  expect(files.has(REPORT)).toBe(false)
  const { length } = sky.asked
  // Longer than the half hour between reports.
  await clock.advance(35 * MINUTE)
  expect(sky.asked.length).toBe(length)
})

test('offline, it says so, tries again, and keeps a recent report for a while', async ($, on) => {
  const { sky, clock } = world(on)
  sky.code = undefined
  await $.session.start(START)
  const panel = await openCard($, 'settings')
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const drawn = async () => JSON.stringify(await backdrop.find({ type: 'Svg' }))
  await panel.select({ key: 'weather', value: 'local' })
  await clock.settle()
  expect(await panel.find({ type: 'Text', text: /Couldn't get the local weather/ })).toBeDefined()
  expect(await drawn()).not.toMatch(/with (rain|snow)/)
  await clock.advance(3 * MINUTE)
  expect(sky.asked.length).toBe(1)

  sky.code = 95
  await clock.advance(3 * MINUTE)
  expect(await drawn()).toMatch(/with rain/)
  sky.code = undefined
  await clock.advance(60 * MINUTE)
  expect(await drawn()).toMatch(/with rain/)
})

for (const [hours, isKept] of [[2, true], [4, false]] as const) {
  test(`offline, a report from ${hours} hours ago is ${isKept ? 'kept' : 'let go'}`, async ($, on) => {
    const { sky, clock, files } = world(on)
    sky.code = undefined
    const at = (await clock.now()) - hours * 60 * MINUTE
    files.set(REPORT, JSON.stringify({ at, place: { name: 'Hanoi', latitude: '21.0', longitude: '105.8', at }, falling: 'snow', isElsewhere: false }))
    files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'lake', weather: 'local', pictures: [] }))
    await $.session.start(START)
    await clock.advance(MINUTE)
    const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
    expect(sky.asked.length).toBeGreaterThan(0)
    expect(/with snow/.test(JSON.stringify(await backdrop.find({ type: 'Svg' })))).toBe(isKept)
  })
}

test('a report another session just made is used without asking again', async ($, on) => {
  const { sky, clock, files } = world(on)
  const at = new Date(2026, 11, 23, 11, 50).getTime()
  files.set(REPORT, JSON.stringify({ at, place: { name: 'Hanoi', latitude: '21.0', longitude: '105.8', at }, falling: 'snow', isElsewhere: false }))
  files.set('C:/Users/sam/.claude/mindscape/settings.json', JSON.stringify({ choice: 'lake', weather: 'local', pictures: [] }))
  await $.session.start(START)
  await clock.settle()
  const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  expect(JSON.stringify(await backdrop.find({ type: 'Svg' }))).toMatch(/with snow/)
  expect(sky.asked).toEqual([])
})

for (const [isElsewhere, words] of [[false, /Sunrise/], [true, /clear day/]] as const) {
  test(isElsewhere ? 'a place in another time zone gives its weather, not its sun' : 'the sun rises when it does there', async ($, on) => {
    // The real sun is up at 8:20 there, so at 9:00 the drawn one has only just risen.
    const { sky, clock } = world(on, [], undefined, 9)
    if (isElsewhere) sky.offset += 3600 * 5
    await $.session.start(START)
    const panel = await openCard($, 'settings')
    const backdrop = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
    await panel.select({ key: 'weather', value: 'local' })
    await clock.settle()
    const drawn = JSON.stringify(await backdrop.find({ type: 'Svg' }))
    expect(drawn).toMatch(words)
    expect(drawn).toMatch(/with rain/)
    expect((await panel.find({ type: 'Text', text: /VPN/ })) !== undefined).toBe(isElsewhere)
  })
}

test('the day is stretched to the sun without a jump', () => {
  const sun = { rise: 500, set: 1010 }
  expect([0, 500, 1010, 1440].map(minute => bySun(minute, sun))).toEqual([0, 380, 1130, 1440])
  for (let minute = 1; minute < 1440; minute++) {
    const step = bySun(minute, sun) - bySun(minute - 1, sun)
    expect(step >= 0 && step <= 2).toBe(true)
  }
  expect(bySun(700, undefined)).toBe(700)
})
