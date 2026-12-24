import { expect, test } from 'claude-code/testing'

import { drawDial, drawWeek } from './dial'
import { addTask, addThought, describeTimer, elapsed, inOrder, isUnderway, keepThought, markTask, METHODS, newFocus, repair, setMethod, settle, skip, startSmall, stop, toggle, toggleFrog } from './focus'
import { mountRow, openCard, run, START, world } from './test-world'

const MINUTE = 60_000
const NOON = new Date(2026, 11, 23, 12, 0).getTime()
const DAY = '2026-12-23'
const FILE = 'C:/Users/sam/.claude/mindscape/focus.json'

test('four rounds of Pomodoro end in a long rest, then start over', () => {
  let focus = toggle({ ...newFocus(NOON), isAutoNext: true }, NOON)
  let now = NOON
  const parts: string[] = []

  for (let i = 0; i < 9; i++) {
    const { phase, length } = focus.timer
    parts.push(`${phase} ${length! / MINUTE}`)
    now += length!
    expect(settle(focus, now - 1).ended).toBeUndefined()
    const next = settle(focus, now)
    expect(next.ended).toBe(phase)
    focus = next.focus
  }
  expect(parts).toEqual(['focus 25', 'rest 5', 'focus 25', 'rest 5', 'focus 25', 'rest 5', 'focus 25', 'long 15', 'focus 25'])
  expect(focus.days[DAY]).toEqual({ ms: 125 * MINUTE, rounds: 5 })
})

test('the next part waits unless told otherwise, and never runs on while nobody is there', () => {
  const started = toggle(newFocus(NOON), NOON)
  expect(settle(started, NOON + 25 * MINUTE).focus.timer.isRunning).toBe(false)
  const slept = settle({ ...started, isAutoNext: true }, NOON + 600 * MINUTE).focus
  expect(slept.timer.isRunning).toBe(false)
  expect(slept.timer.phase).toBe('rest')
  // Ten hours asleep is still one round.
  expect(slept.days[DAY]).toEqual({ ms: 25 * MINUTE, rounds: 1 })
})

test('a pause holds the time, and stopping or skipping keeps what was focused without a round', () => {
  const paused = toggle(toggle(newFocus(NOON), NOON), NOON + 10 * MINUTE)
  expect(elapsed(paused.timer, NOON + 60 * MINUTE)).toBe(10 * MINUTE)
  const again = toggle(paused, NOON + 60 * MINUTE)
  expect(settle(again, NOON + 74 * MINUTE).ended).toBeUndefined()
  expect(settle(again, NOON + 75 * MINUTE).ended).toBe('focus')
  const skipped = skip(again, NOON + 62 * MINUTE)
  expect([skipped.timer.phase, skipped.timer.isRunning, skipped.timer.round]).toEqual(['rest', true, 0])
  expect(skipped.days[DAY]).toEqual({ ms: 12 * MINUTE, rounds: 0 })
  expect(stop(skipped, NOON + 64 * MINUTE).days[DAY]).toEqual({ ms: 12 * MINUTE, rounds: 0 })
  expect(isUnderway(stop(again, NOON + 62 * MINUTE).timer, NOON + 62 * MINUTE)).toBe(false)
})

test('Flowtime runs until it is ended, then rests for a fifth as long', () => {
  const flow = toggle(setMethod(newFocus(NOON), 'flow', NOON), NOON)
  expect(settle(flow, NOON + 300 * MINUTE).ended).toBeUndefined()
  const rest = skip(flow, NOON + 50 * MINUTE)
  expect([rest.timer.phase, rest.timer.length]).toEqual(['rest', 10 * MINUTE])
  expect(rest.days[DAY]).toEqual({ ms: 50 * MINUTE, rounds: 1 })
  expect(settle(rest, NOON + 60 * MINUTE).focus.timer.length).toBeNull()
})

test('a sitting left over from yesterday is not picked up', () => {
  const paused = toggle(toggle(newFocus(NOON), NOON), NOON + 10 * MINUTE)
  const tomorrow = NOON + 1440 * MINUTE
  expect(isUnderway(paused.timer, tomorrow)).toBe(false)
  expect(elapsed(toggle(paused, tomorrow).timer, tomorrow)).toBe(0)
})

test('rounds go to the task in hand, and a finished task hands over to the next', () => {
  let focus = addTask(addTask(addTask(newFocus(NOON), '  Write   the report ', NOON), 'Email', NOON + 1), '   ', NOON + 2)
  expect(focus.tasks.map(({ name }) => name)).toEqual(['Write the report', 'Email'])
  const [first, second] = focus.tasks
  focus = settle(toggle(focus, NOON), NOON + 25 * MINUTE).focus
  expect(focus.tasks.map(({ rounds }) => rounds)).toEqual([1, 0])
  focus = markTask(focus, first!.id)
  expect(focus.task).toBe(second!.id)
  expect(markTask(focus, second!.id).task).toBe('')
})

test('a damaged file gives a clean timer and keeps what is sound', () => {
  for (const bad of [undefined, null, 3, {}, { method: 'nope' }, { method: 'deep', timer: { phase: 'x' } }]) expect(repair(bad, NOON).timer.phase).toBe('focus')
  const kept = repair({ method: 'deep', timer: null, tasks: [{ id: 't1', name: 'A', rounds: 2, isDone: false }, { id: 4 }], task: 't1', days: { [DAY]: { ms: 5, rounds: 1 }, x: 1 } }, NOON)
  expect([kept.timer.length, kept.tasks.length, kept.task, Object.keys(kept.days).length]).toEqual([90 * MINUTE, 1, 't1', 1])
})

/** The four figures a dial shows at rest, read from how far each strip is moved. */
function figures(svg: string): string {
  return [...svg.matchAll(/translateY\(-(\d+)px\)[^>]*>((?:<text[^>]*>\d<\/text>)+)/g)].map(([, moved, strip]) => [...strip!.matchAll(/>(\d)</g)][Number(moved) / 66]![1]).join('')
}

test('the dial shows the right time in every state', () => {
  const at = (method: keyof typeof METHODS, seconds: number) => figures(drawDial(toggle(setMethod(newFocus(NOON), method, NOON), NOON), NOON + seconds * 1000))
  expect([0, 0.5, 1, 59, 60, 61, 899, 1499, 1499.9, 1500].map(s => at('pomodoro', s))).toEqual(['2500', '2500', '2459', '2401', '2400', '2359', '1001', '0001', '0001', '0000'])
  expect([0, 9.9, 10, 61, 3599, 5999].map(s => at('flow', s))).toEqual(['0000', '0009', '0010', '0101', '5959', '9959'])
  expect(at('deep', 0)).toBe('9000')
  const long = drawDial(toggle(setMethod(newFocus(NOON), 'flow', NOON), NOON), NOON + 6061_000)
  expect(figures(long)).toBe('0101')
  expect(long).toMatch(/y="130">1</)
  for (const svg of [long, drawWeek({ [DAY]: { ms: 9e6, rounds: 3 } }, NOON), drawWeek({}, NOON)]) expect(svg).not.toMatch(/NaN|undefined|Infinity/)
})

/** The row's words, its clock among them. */
const wordsOf = async (row: Awaited<ReturnType<typeof mountRow>>) => [...(await row.findAll({ type: 'Text' })), ...((await row.find({ key: 'clock' })) ? await row.findAll({ type: 'Text', in: 'clock' }) : [])].map(({ text }) => text)
const labelsOf = async (row: Awaited<ReturnType<typeof mountRow>>) => (await row.findAll({ type: 'Button' })).map(({ props }) => props.label)

test('a round runs from start to rest, in the card and in the row', async ($, on) => {
  const { clock, files, heard } = world(on)
  await $.session.start(START)
  const row = await openCard($, 'focus')
  await row.press({ key: 'tab-tasks' })
  await row.input({ key: 'task-new-', text: 'Write the report' } as never)
  await clock.settle()
  await row.press({ key: 'tab-focus' })
  await row.press({ key: 'toggle' })
  expect(JSON.stringify(await row.find({ key: 'toggle' }))).toMatch(/Pause/)
  await row.press({ key: 'close' })
  expect(await labelsOf(row)).toEqual(['Pause', 'End', 'More'])
  expect(await wordsOf(row)).toEqual(expect.arrayContaining(['Focus', '25:00', 'Write the report']))

  await clock.advance(5 * MINUTE)
  await row.press({ key: 'toggle' })
  await clock.advance(3 * MINUTE)
  expect((await wordsOf(row)).some(text => /^(20:00|19:5\d)$/.test(text))).toBe(true)
  expect(await labelsOf(row)).toEqual(['Resume', 'End', 'More'])
  await row.press({ key: 'toggle' })
  await clock.advance(20 * MINUTE + 2000)
  expect(heard.length).toBe(1)
  expect(heard[0]).toMatch(/Focus round done. Take 5 min/)
  expect(await wordsOf(row)).toEqual(expect.arrayContaining(['Break', '5:00']))
  expect(await labelsOf(row)).toEqual(['Start', 'Skip', 'End', 'More'])
  await row.press({ key: 'open' })
  expect(await row.find({ type: 'Text', text: 'Today: 25 min, 1 round' })).toBeDefined()
  expect(JSON.parse(files.get(FILE)!).tasks[0].rounds).toBe(1)

  await row.press({ key: 'toggle' })
  await clock.advance(5 * MINUTE + 2000)
  expect(heard[1]).toMatch(/Break over/)
  await row.press({ key: 'stop' })
  await row.press({ key: 'close' })
  expect(await row.find({ type: 'Button' })).toBeUndefined()
})

test('the clock in the row counts by itself, stops when paused, and is set right again', async ($, on) => {
  const { clock } = world(on)
  await $.session.start(START)
  await run($, 'mindscape')
  const row = await mountRow($)
  await row.press({ key: 'close' })
  const shown = async () => (await row.findAll({ type: 'Text', in: 'clock' })).map(({ text }) => text).join('')
  await row.press({ key: 'toggle' })
  expect(await shown()).toBe('25:00')
  await row.advance(3000)
  expect(await shown()).toBe('24:57')
  await clock.advance(66_000)
  expect(await shown()).toMatch(/^(24:00|23:5\d)$/)
  await row.press({ key: 'toggle' })
  const still = await shown()
  await row.advance(5000)
  expect(await shown()).toBe(still)
})

test('a timer started in another session shows here, and one it saw end is not announced twice', async ($, on) => {
  const { clock, files, heard } = world(on)
  await $.session.start(START)
  const row = await mountRow($)
  const now = await clock.now()
  const running = toggle(newFocus(now), now)
  files.set(FILE, JSON.stringify(running))
  await clock.advance(6000)
  expect(await labelsOf(row)).toEqual(['Pause', 'End', 'More'])

  files.set(FILE, JSON.stringify(settle(running, now + 25 * MINUTE).focus))
  await clock.advance(25 * MINUTE)
  expect(heard).toEqual([])
  expect(await wordsOf(row)).toEqual(expect.arrayContaining(['Break', '5:00']))
})

test('every other control on the focus tab works and is saved', async ($, on) => {
  const { clock, files } = world(on)
  await $.session.start(START)
  const panel = await openCard($, 'focus')
  const saved = () => JSON.parse(files.get(FILE)!)
  await panel.select({ key: 'method', value: 'deep' })
  await clock.settle()
  expect([saved().method, saved().timer.length]).toEqual(['deep', 90 * MINUTE])
  await panel.press({ key: 'auto' })
  expect(saved().isAutoNext).toBe(true)

  await panel.press({ key: 'tab-tasks' })
  await panel.input({ key: 'task-new-', text: 'One' } as never)
  await clock.advance(1000)
  const [one] = saved().tasks
  await panel.input({ key: `task-new-${one.id}`, text: 'Two' } as never)
  await clock.settle()
  const two = saved().tasks[1]
  await panel.press({ key: `pick-${two.id}` })
  expect(saved().task).toBe(two.id)
  await panel.press({ key: `mark-${two.id}` })
  expect([saved().tasks[1].isDone, saved().task]).toEqual([true, one.id])
  await panel.press({ key: `drop-${two.id}` })
  expect(saved().tasks.length).toBe(1)
  await panel.press({ key: 'tab-focus' })
  await panel.press({ key: 'toggle' })
  await panel.press({ key: 'skip' })
  expect(saved().timer.phase).toBe('rest')
})

test('the line above the message box reads well at each end', () => {
  const started = toggle(newFocus(NOON), NOON)
  expect([0, 23.5, 24.5].map(m => describeTimer(started, NOON + m * MINUTE))).toEqual(['Focus: 25 min left', 'Focus: 2 min left', 'Focus: last minute'])
})

test('five minutes end in a choice: going on makes a whole round, stopping keeps the five', () => {
  const small = startSmall({ ...newFocus(NOON), isAutoNext: true }, NOON)
  expect(describeTimer(small, NOON)).toBe('5-minute start: 5 min left')
  expect(settle(small, NOON + 5 * MINUTE - 1).ended).toBeUndefined()
  const { focus: asked, ended } = settle(small, NOON + 5 * MINUTE)
  expect(ended).toBe('trial')
  expect([asked.timer.isRunning, asked.days, describeTimer(asked, NOON + 9 * MINUTE)]).toEqual([false, {}, '5 minutes done. Keep going?'])
  // However long they take to choose, only the five minutes count.
  const on = toggle(asked, NOON + 9 * MINUTE)
  expect(on.timer.trial).toBeUndefined()
  expect(settle(on, NOON + 29 * MINUTE - 1).ended).toBeUndefined()
  expect(settle(on, NOON + 29 * MINUTE).focus.days[DAY]).toEqual({ ms: 25 * MINUTE, rounds: 1 })
  expect(stop(asked, NOON + 9 * MINUTE).days[DAY]).toEqual({ ms: 5 * MINUTE, rounds: 0 })
  expect(isUnderway(stop(asked, NOON + 9 * MINUTE).timer, NOON + 9 * MINUTE)).toBe(false)
})

test('five minutes can be paused, work with every method, and never replace a round that is on', () => {
  const paused = toggle(startSmall(newFocus(NOON), NOON), NOON + 2 * MINUTE)
  expect(settle(toggle(paused, NOON + 60 * MINUTE), NOON + 63 * MINUTE).ended).toBe('trial')
  for (const method of Object.keys(METHODS) as (keyof typeof METHODS)[]) {
    const { timer } = settle(startSmall(setMethod(newFocus(NOON), method, NOON), NOON), NOON + 5 * MINUTE).focus
    expect(timer.length).toBe(setMethod(newFocus(NOON), method, NOON).timer.length)
  }
  const running = toggle(newFocus(NOON), NOON)
  expect(startSmall(running, NOON + MINUTE)).toBe(running)
})

test('the frog stays first until it is done, and comes next', () => {
  let focus = ['A', 'B', 'C'].reduce((now, name) => addTask(now, name, NOON), newFocus(NOON))
  const [a, b, c] = focus.tasks.map(({ id }) => id)
  expect(new Set([a, b, c]).size).toBe(3)
  const names = () => inOrder(focus).map(({ name }) => name).join('')
  focus = toggleFrog(focus, c!)
  expect([names(), focus.task]).toEqual(['CAB', c])
  // During a round, the task in hand stays.
  const busy = toggleFrog(toggle(focus, NOON), b!)
  expect([busy.frog, busy.task]).toEqual([b, c])
  expect(markTask(busy, c!).task).toBe(b)
  focus = markTask(focus, c!)
  expect([names(), focus.frog, focus.task]).toEqual(['ABC', '', a])
  expect(toggleFrog(toggleFrog(focus, b!), b!).frog).toBe('')
})

test('a file from before frogs and thoughts keeps its tasks, and odd ones are dropped', () => {
  const { frog, thoughts, ...old } = addTask(newFocus(NOON), 'A', NOON)
  const kept = repair(JSON.parse(JSON.stringify(old)), NOON)
  expect([kept.tasks.length, kept.frog, kept.thoughts]).toEqual([1, '', []])
  const odd = repair({ ...old, frog: 'gone', thoughts: [{ id: 't1', text: 'Milk' }, 7, { id: 't2' }], timer: { ...old.timer, trial: 'x', spent: 5 } }, NOON)
  expect([odd.frog, odd.thoughts.length, odd.timer.spent]).toEqual(['', 1, 0])
})

test('a thought becomes a task only where there is room', () => {
  let focus = addThought(addThought(newFocus(NOON), '  Buy   milk ', NOON), ' ', NOON)
  expect(focus.thoughts.map(({ text }) => text)).toEqual(['Buy milk'])
  const { id } = focus.thoughts[0]!
  expect(keepThought(focus, id, NOON).tasks[0]!.name).toBe('Buy milk')
  expect(keepThought(focus, id, NOON).thoughts).toEqual([])
  for (let i = 0; i < 40; i++) focus = addTask(focus, `Task ${i}`, NOON)
  expect(keepThought(focus, id, NOON)).toBe(focus)
})

test('the panel starts small, asks, goes on, and brings the thoughts back at the break', async ($, on) => {
  const { clock, files, heard } = world(on)
  await $.session.start(START)
  const panel = await openCard($, 'focus')
  const saved = () => JSON.parse(files.get(FILE)!)
  const has = async (key: string) => (await panel.find({ key })) !== undefined
  expect(await has('thought-new-')).toBe(false)
  await panel.press({ key: 'small' })
  expect([await has('small'), await has('thought-new-')]).toEqual([false, true])
  await clock.advance(5 * MINUTE + 1000)
  expect(heard).toEqual(['5 minutes done. Keep going, or stop here?'])
  expect([await has('skip'), JSON.stringify(await panel.find({ key: 'toggle' })).includes('Keep going')]).toEqual([false, true])
  await panel.press({ key: 'close' })
  expect([await wordsOf(panel), await labelsOf(panel)]).toEqual([['5 minutes done. Keep going?'], ['Keep going', 'Stop', 'More']])
  await panel.press({ key: 'toggle' })
  expect(await labelsOf(panel)).toEqual(['Pause', 'End', 'More'])
  await panel.press({ key: 'open' })

  await panel.input({ key: 'thought-new-', text: 'Buy milk' } as never)
  await clock.settle()
  const [milk] = saved().thoughts
  await panel.input({ key: `thought-new-${milk.id}`, text: 'Call Sam' } as never)
  await clock.settle()
  const sam = saved().thoughts[1]
  expect(await panel.find({ type: 'Text', text: '2 saved for your break.' })).toBeDefined()
  await panel.press({ key: 'tab-tasks' })
  expect(await panel.find({ type: 'Text', text: '2 saved for your break.' })).toBeDefined()
  expect(await panel.find({ type: 'Text', text: 'Buy milk' })).toBeUndefined()

  await clock.advance(20 * MINUTE + 1000)
  expect(heard[1]).toBe('Focus round done. Take 5 min. 2 saved thoughts to look at.')
  expect(await panel.find({ type: 'Text', text: 'Buy milk' })).toBeDefined()
  await panel.press({ key: `keep-${milk.id}` })
  await panel.press({ key: `forget-${sam.id}` })
  expect([saved().thoughts, saved().tasks[0].name]).toEqual([[], 'Buy milk'])
  await panel.press({ key: `frog-${saved().tasks[0].id}` })
  expect(saved().frog).toBe(saved().tasks[0].id)
  const frog = `frog-${saved().frog}`
  expect(JSON.stringify(await panel.find({ key: frog }))).toMatch(/🐸/)
  await panel.press({ key: frog })
  expect(saved().frog).toBe('')
})

test('stopping after five minutes ends the sitting', async ($, on) => {
  const { clock, files } = world(on)
  await $.session.start(START)
  const panel = await openCard($, 'focus')
  await panel.press({ key: 'small' })
  await clock.advance(6 * MINUTE)
  await panel.press({ key: 'stop' })
  const { timer, days } = JSON.parse(files.get(FILE)!)
  expect([timer.spent, timer.trial, Object.values(days)]).toEqual([0, undefined, [{ ms: 5 * MINUTE, rounds: 0 }]])
  expect(await panel.find({ key: 'small' })).toBeDefined()
})

test('/mindscape opens the card on the timer, then the row alone, which runs a whole sitting', async ($, on) => {
  const { clock, files } = world(on)
  await $.session.start(START)
  const row = await openCard($, 'music')
  const saved = () => JSON.parse(files.get(FILE)!)
  // From another tab, or closed, it opens the timer; from the timer, it leaves the row.
  expect((await run($, 'mindscape')).text).toMatch(/^Focus card opened above the message box/)
  expect(await row.find({ key: 'small' })).toBeDefined()
  expect((await run($, 'mindscape')).text).toMatch(/^Timer alone shown/)
  expect(await labelsOf(row)).toEqual(['Start', 'Hide', 'More'])
  await run($, 'mindscape')
  expect(await row.find({ key: 'small' })).toBeDefined()
  await row.press({ key: 'close' })
  expect(await labelsOf(row)).toEqual(['Start', 'Hide', 'More'])
  await row.press({ key: 'toggle' })
  await clock.advance(25 * MINUTE + 1000)
  await row.press({ key: 'skip' })
  expect([await labelsOf(row), saved().timer.round]).toEqual([['Start', 'End', 'More'], 1])
  await row.press({ key: 'stop' })
  await row.press({ key: 'hide' })
  expect([await labelsOf(row), saved().isPinned]).toEqual([[], false])
})

test("yesterday's half-done sitting shows as a new one, in the row and the card", async ($, on) => {
  const { clock, files } = world(on)
  const then = (await clock.now()) - 1440 * MINUTE
  // As a version with a floating timer saved it.
  files.set(FILE, JSON.stringify({ ...toggle(toggle(newFocus(then), then), then + MINUTE), isPinned: true, isFloating: false }))
  await $.session.start(START)
  const row = await mountRow($)
  expect([await wordsOf(row), await labelsOf(row)]).toEqual([['Focus', '25:00'], ['Start', 'Hide', 'More']])
  await row.press({ key: 'open' })
  expect(await row.find({ key: 'small' })).toBeDefined()
})

test('an untouched timer stays the same from one look to the next', () => {
  expect(repair(undefined, NOON + 5000)).toEqual(repair(undefined, NOON))
})

test('long lists show a page at a time, turn to what is added, and stay in range as items go', async ($, on) => {
  const { clock, files } = world(on)
  let long = newFocus(await clock.now())
  for (let i = 0; i < 5; i++) long = addTask(long, `Task ${i}`, NOON + i)
  for (let i = 0; i < 4; i++) long = addThought(long, `Thought ${i}`, NOON + i)
  files.set(FILE, JSON.stringify(long))
  await $.session.start(START)
  const panel = await openCard($, 'tasks')
  const shown = async (kind: string) => (await panel.findAll({ type: 'Button' })).filter(({ key }) => key?.startsWith(kind)).length
  expect([await shown('mark-'), await shown('keep-')]).toEqual([3, 3])
  // Each list turns by itself.
  await panel.press({ key: 'thoughts-next' })
  expect([await shown('mark-'), await shown('keep-')]).toEqual([3, 1])
  await panel.press({ key: `forget-${long.thoughts[3]!.id}` })
  expect([await shown('keep-'), await panel.find({ key: 'thoughts-next' })]).toEqual([3, undefined])

  await panel.input({ key: `task-new-${long.tasks[4]!.id}`, text: 'Task 5' } as never)
  await clock.settle()
  expect(await panel.find({ type: 'Text', text: '2 of 2' })).toBeDefined()
  expect(JSON.stringify(await panel.findAll({ type: 'Button' }))).toMatch(/Task 5/)
  await panel.press({ key: 'tasks-back' })
  expect(await panel.find({ key: 'tasks-back' })).toBeUndefined()
})
