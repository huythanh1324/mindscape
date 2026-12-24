import type { Focus, Method, Phase, Timer } from '../types'

// The focus timer, as plain rules: each takes what stands and the time, and
// gives what stands next. Sessions share one timer, and any of them may move it
// on, so the same start always has to lead to the same end.

const MINUTE = 60_000
/** Later than this, nobody was there: the computer slept, or no session was open. */
const LATE = 2 * MINUTE
const DAYS_KEPT = 30
export const MOST_TASKS = 30
export const MOST_THOUGHTS = 50
const TRIAL = 5 * MINUTE

/** In minutes; no `focus` is a stretch as long as the person likes. */
type Plan = { label: string; about: string; focus?: number; rest: number; long: number; rounds: number }

export const METHODS: Record<Method, Plan> = {
  pomodoro: { label: 'Pomodoro (25 / 5)', about: '25 minutes of focus, then 5 of rest. After 4 rounds, a 15-minute rest.', focus: 25, rest: 5, long: 15, rounds: 4 },
  ratio: { label: 'Long rounds (52 / 17)', about: '52 minutes of focus, then a full 17 away from the screen.', focus: 52, rest: 17, long: 17, rounds: 3 },
  deep: { label: 'Deep work (90 / 20)', about: '90 minutes on one hard thing, then 20 of rest. Two rounds are plenty for a day.', focus: 90, rest: 20, long: 30, rounds: 2 },
  flow: { label: 'Flowtime', about: 'Work until your focus fades, then rest for a fifth of that time.', rest: 5, long: 5, rounds: 1 },
}

export function dayOf(now: number): string {
  const date = new Date(now)

  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

// `since` counts only while it runs. The time now would make each look at an untouched timer a change, drawn again.
function newTimer(method: Method, now: number): Timer {
  const { focus } = METHODS[method]

  return { phase: 'focus', isRunning: false, since: 0, spent: 0, length: focus === undefined ? null : focus * MINUTE, round: 0, day: dayOf(now) }
}

export function newFocus(now: number): Focus {
  return { method: 'pomodoro', isAutoNext: false, isPinned: false, timer: newTimer('pomodoro', now), tasks: [], task: '', frog: '', thoughts: [], days: {} }
}

/** How much of this part has passed, in milliseconds. */
export const elapsed = ({ isRunning, since, spent }: Timer, now: number) => spent + (isRunning ? Math.max(0, now - since) : 0)

/** When it runs out, if it is running and has an end. */
export const endOf = ({ isRunning, since, spent, length }: Timer) => (isRunning && length !== null ? since + length - spent : undefined)

/** Whether the person is in the middle of a sitting, so its timer is worth showing. */
export const isUnderway = ({ isRunning, spent, phase, round, day }: Timer, now: number) => isRunning || (day === dayOf(now) && (spent > 0 || phase !== 'focus' || round > 0))

/** The timer to show: what is left of another day's sitting gives way to a new one, as starting it would. */
export const timerNow = ({ timer, method }: Focus, now: number) => (isUnderway(timer, now) ? timer : newTimer(method, now))

/** Adds focused time, and a round when one was finished, to the day and to the task in hand. */
function credit(focus: Focus, ms: number, isRound: boolean, at: number): Focus {
  const day = dayOf(at)
  const last = focus.days[day] ?? { ms: 0, rounds: 0 }
  const rounds = isRound ? 1 : 0
  const days = { ...focus.days, [day]: { ms: last.ms + ms, rounds: last.rounds + rounds } }

  return {
    ...focus,
    days: Object.fromEntries(Object.entries(days).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-DAYS_KEPT)),
    tasks: focus.tasks.map(task => (task.id === focus.task ? { ...task, rounds: task.rounds + rounds } : task)),
  }
}

/** Leaves the part in hand for the one after it. */
function goOn(focus: Focus, at: number, isDone: boolean, isRunning: boolean): Focus {
  const { method, timer } = focus
  const plan = METHODS[method]
  const base = { isRunning, since: at, spent: 0, day: dayOf(at) }

  if (timer.phase !== 'focus') {
    return { ...focus, timer: { ...newTimer(method, at), ...base, round: timer.phase === 'long' ? 0 : timer.round } }
  }
  const spent = Math.min(elapsed(timer, at), timer.length ?? Infinity)
  const isRound = isDone || (timer.length === null && spent >= 10 * MINUTE)
  const round = timer.round + (isRound ? 1 : 0)
  const isLong = plan.rounds > 1 && isRound && round % plan.rounds === 0
  const minutes = timer.length === null ? Math.min(30, Math.max(1, Math.round(spent / 5 / MINUTE))) : isLong ? plan.long : plan.rest

  return { ...credit(focus, spent, isRound, at), timer: { ...base, phase: isLong ? 'long' : 'rest', length: minutes * MINUTE, round } }
}

/** Moves on from a part that has run out; `ended` says which. */
export function settle(focus: Focus, now: number): { focus: Focus; ended?: Phase | 'trial' } {
  const end = endOf(focus.timer)

  if (end === undefined || now < end) return { focus }

  if (focus.timer.trial === 'running') {
    // The five minutes count as the start of a whole round, should they go on.
    const { length } = newTimer(focus.method, end)

    return { focus: { ...focus, timer: { ...focus.timer, isRunning: false, since: end, spent: TRIAL, length, trial: 'over' } }, ended: 'trial' }
  }

  return { focus: goOn(focus, end, true, focus.isAutoNext && now - end < LATE), ended: focus.timer.phase }
}

/** Starts, pauses or resumes. */
export function toggle(focus: Focus, now: number): Focus {
  const { timer } = focus

  if (timer.isRunning) return { ...focus, timer: { ...timer, isRunning: false, spent: elapsed(timer, now), since: now } }
  // Yesterday's half-done sitting isn't picked up again.
  const { trial, ...next } = timer.day === dayOf(now) ? timer : newTimer(focus.method, now)

  return { ...focus, timer: { ...next, ...(trial === 'running' && { trial }), isRunning: true, since: now } }
}

/** Whether a round is about to begin, whole or as just five minutes. */
export const isReady = ({ phase, isRunning, spent }: Timer) => phase === 'focus' && !isRunning && spent === 0

/** Starts just five minutes, after which the person chooses to go on or stop. */
export function startSmall(focus: Focus, now: number): Focus {
  if (!isReady(focus.timer)) return focus
  const { timer } = toggle(focus, now)

  return { ...focus, timer: { ...timer, length: TRIAL, trial: 'running' } }
}

/** Goes to the next part now. Time already focused counts; the round, only if it was finished. */
export const skip = (focus: Focus, now: number): Focus => goOn(focus, now, false, focus.timer.isRunning)

/** Ends the sitting, keeping the time focused so far. */
export function stop(focus: Focus, now: number): Focus {
  const { timer, method } = focus
  const spent = timer.phase === 'focus' ? Math.min(elapsed(timer, now), timer.length ?? Infinity) : 0

  return { ...(spent > 0 ? credit(focus, spent, false, now) : focus), timer: newTimer(method, now) }
}

export function setMethod(focus: Focus, method: Method, now: number): Focus {
  return { ...stop(focus, now), method, timer: newTimer(method, now) }
}

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ').slice(0, 120)

function newId(among: readonly { id: string }[], now: number): string {
  let at = now
  while (among.some(({ id }) => id === `t${at.toString(36)}`)) at++

  return `t${at.toString(36)}`
}

export function addTask(focus: Focus, text: string, now: number): Focus {
  const name = tidy(text)

  if (name === '' || focus.tasks.length >= MOST_TASKS) return focus
  const id = newId(focus.tasks, now)

  return { ...focus, tasks: [...focus.tasks, { id, name, rounds: 0, isDone: false }], task: focus.task === '' ? id : focus.task }
}

/** The tasks as shown: the frog first. */
export const inOrder = ({ tasks, frog }: Focus) => [...tasks.filter(({ id }) => id === frog), ...tasks.filter(({ id }) => id !== frog)]

/** The first task still to do takes the place of one that is done or gone; a frog that is done is one no more. */
function pickNext(last: Focus): Focus {
  const focus = last.tasks.some(({ id, isDone }) => id === last.frog && !isDone) ? last : { ...last, frog: '' }
  const current = focus.tasks.find(({ id }) => id === focus.task)

  return current === undefined || current.isDone ? { ...focus, task: inOrder(focus).find(({ isDone }) => !isDone)?.id ?? '' } : focus
}

export const pickTask = (focus: Focus, id: string): Focus => ({ ...focus, task: id })
export const markTask = (focus: Focus, id: string): Focus =>
  pickNext({ ...focus, tasks: focus.tasks.map(task => (task.id === id ? { ...task, isDone: !task.isDone } : task)) })
export const removeTask = (focus: Focus, id: string): Focus => pickNext({ ...focus, tasks: focus.tasks.filter(task => task.id !== id) })

/** Makes a task the frog, and the one in hand unless a round is on; or lets it be a plain task again. */
export function toggleFrog(focus: Focus, id: string): Focus {
  if (focus.frog === id) return { ...focus, frog: '' }
  const { timer } = focus
  const isBusy = timer.phase === 'focus' && (timer.isRunning || timer.spent > 0)

  return pickNext({ ...focus, frog: id, task: isBusy ? focus.task : id })
}

export function addThought(focus: Focus, words: string, now: number): Focus {
  const text = tidy(words)

  return text === '' || focus.thoughts.length >= MOST_THOUGHTS ? focus : { ...focus, thoughts: [...focus.thoughts, { id: newId(focus.thoughts, now), text }] }
}

export const removeThought = (focus: Focus, id: string): Focus => ({ ...focus, thoughts: focus.thoughts.filter(thought => thought.id !== id) })

/** Turns a thought into a task, if there is room for one more. */
export function keepThought(focus: Focus, id: string, now: number): Focus {
  const thought = focus.thoughts.find(thought => thought.id === id)
  const next = thought === undefined ? focus : addTask(focus, thought.text, now)

  return next === focus ? focus : removeThought(next, id)
}

export const PHASES: Record<Phase, string> = { focus: 'Focus', rest: 'Break', long: 'Long break' }

const TIPS = [
  'Look at something far away for 20 seconds.',
  'Stand up and stretch your shoulders.',
  'Drink some water.',
  'Take five slow breaths.',
  'Walk around for a minute.',
]
export const tipFor = (round: number) => TIPS[round % TIPS.length]!

export function inWords(ms: number): string {
  const minutes = Math.floor(ms / MINUTE)
  const [h, m] = [Math.floor(minutes / 60), minutes % 60]

  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** What the button that starts and stops it says. */
export const actionOf = ({ isRunning, spent, trial }: Timer) => (trial === 'over' ? 'Keep going' : isRunning ? 'Pause' : spent > 0 ? 'Resume' : 'Start')

export function nameOf({ phase, isRunning, spent, trial }: Timer): string {
  if (trial === 'over') return '5 minutes done'

  return `${trial === 'running' ? '5-minute start' : PHASES[phase]}${isRunning || spent === 0 ? '' : ', paused'}`
}

/** For the row above the message box, which changes once a minute. */
export function describeTimer({ timer }: Focus, now: number): string {
  if (timer.trial === 'over') return '5 minutes done. Keep going?'
  const spent = elapsed(timer, now)

  if (timer.length === null) return `${PHASES.focus}: ${inWords(spent)} so far`
  const left = Math.ceil((timer.length - spent) / MINUTE)
  const isWaiting = !timer.isRunning && timer.spent === 0

  return isWaiting ? `${PHASES[timer.phase]} is next: ${left} min` : `${timer.trial === 'running' ? '5-minute start' : PHASES[timer.phase]}: ${left <= 1 ? 'last minute' : `${left} min left`}${timer.isRunning ? '' : ', paused'}`
}

/** Read from a file that another version, or a crash, may have left in any state. */
export function repair(saved: any, now: number): Focus {
  const clean = newFocus(now)

  if (saved === null || typeof saved !== 'object' || !(saved.method in METHODS)) return clean
  const { timer } = saved
  const isWhole =
    timer?.phase in PHASES && typeof timer.isRunning === 'boolean' && [timer.since, timer.spent, timer.round].every(Number.isFinite) && (timer.length === null || timer.length > 0) && typeof timer.day === 'string' && [undefined, 'running', 'over'].includes(timer.trial)
  const tasks = (Array.isArray(saved.tasks) ? saved.tasks : []).filter((task: any) => typeof task?.id === 'string' && typeof task.name === 'string' && Number.isFinite(task.rounds)).slice(0, MOST_TASKS)
  const thoughts = (Array.isArray(saved.thoughts) ? saved.thoughts : []).filter((thought: any) => typeof thought?.id === 'string' && typeof thought.text === 'string').slice(0, MOST_THOUGHTS)
  const days = Object.entries(saved.days ?? {}).filter(([day, d]: [string, any]) => /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(d?.ms) && Number.isFinite(d?.rounds))

  return {
    method: saved.method,
    isAutoNext: saved.isAutoNext === true,
    isPinned: saved.isPinned === true,
    timer: isWhole ? timer : newTimer(saved.method, now),
    tasks,
    task: tasks.some((task: any) => task.id === saved.task) ? saved.task : '',
    frog: tasks.some((task: any) => task.id === saved.frog && !task.isDone) ? saved.frog : '',
    thoughts,
    days: Object.fromEntries(days) as Focus['days'],
  }
}
