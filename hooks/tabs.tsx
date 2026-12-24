import type { Elements, EngineInterface } from 'claude-code'

import type { Choices, Method, Sound, Track } from '../types'
import { drawDial, drawWeek } from './dial'
import { addTask, addThought, dayOf, inOrder, inWords, isReady, isUnderway, keepThought, markTask, METHODS, pickTask, removeTask, removeThought, setMethod, skip, startSmall, stop, timerNow, tipFor, toggle, toggleFrog } from './focus'
import { linkTo, linkToAll, moveUp, SOUNDS } from './music'
import { drawPager, pageOf, turnTo } from './pager'
import { hush, play, readPlaying, show } from './player'
import { addTracks, catchUp, catchUpMusic, readFocus, readNote, readPlaylist } from './sitting'

/** In pixels. */
const DIAL = { wide: 136, narrow: 112 }
const WEEK = { width: 210, height: 54 }

type Table = Elements['desktop']

/** Two halves side by side where there is room for them, as the card has to stay low. */
const halves = (isWide: boolean) => ({ flexDirection: isWide ? 'row' : 'column', gap: isWide ? 3 : 1 }) as const
const half = (isWide: boolean) => ({ flexDirection: 'column', gap: 1, minWidth: 0, ...(isWide && { width: '50%' }) }) as const
/** How many of a list show at a time. */
const several = (isWide: boolean) => (isWide ? 3 : 2)

export async function drawFocus($: EngineInterface, { Box, Button, Input, Select, Svg, Text }: Table, isWide: boolean) {
  const { current, now } = await readFocus($)
  const { method, tasks, task, thoughts, days, isAutoNext } = current
  const isOn = isUnderway(current.timer, now)
  const timer = timerNow(current, now)
  const isFlowing = timer.length === null && timer.phase === 'focus'
  const today = days[dayOf(now)] ?? { ms: 0, rounds: 0 }
  const isAsked = timer.trial === 'over'
  const isFocusing = timer.phase === 'focus' && (timer.isRunning || timer.spent > 0)
  const start = isAsked ? 'Keep going' : timer.isRunning ? 'Pause' : timer.spent > 0 ? 'Resume' : timer.phase === 'focus' ? 'Start focus' : 'Start break'
  const inHand = tasks.find(({ id }) => id === task)
  const dial = isWide ? DIAL.wide : DIAL.narrow

  return (
    <Box flexDirection={isWide ? 'row' : 'column'} gap={isWide ? 3 : 1}>
      <Box alignItems="center" gap={2} flexShrink={0}>
        <Box flexShrink={0}>
          <Svg source={drawDial({ ...current, timer }, now)} alt={`${timer.phase === 'focus' ? 'Focus' : 'Break'} timer`} width={dial} height={dial} />
        </Box>
        <Box flexDirection="column" gap={1} minWidth={0}>
          <Box gap={1}>
            <Button key="toggle" variant="primary" label={start} onPress={() => catchUp($, toggle)} />
            {isReady(timer) && <Button key="small" label="Just 5 minutes" onPress={() => catchUp($, startSmall)} />}
            {isOn && !isReady(timer) && !isAsked && <Button key="skip" label={isFlowing ? 'Take a break' : timer.phase === 'focus' ? 'Skip to break' : 'Skip break'} onPress={() => catchUp($, skip)} />}
            {isOn && <Button key="stop" label={isAsked ? 'Stop' : 'End'} onPress={() => catchUp($, stop)} />}
          </Box>
          <Text bold>Today: {inWords(today.ms)}{today.rounds > 0 ? `, ${today.rounds === 1 ? '1 round' : `${today.rounds} rounds`}` : ''}</Text>
          <Svg source={drawWeek(days, now)} alt="Focus over the last seven days" {...WEEK} />
        </Box>
      </Box>
      <Box flexDirection="column" gap={1} flexGrow={1} flexShrink={1} minWidth={0}>
        {timer.phase !== 'focus' ? <Text>{tipFor(timer.round)}</Text> : inHand && <Text wrap="truncate-end">Working on: {inHand.name}</Text>}
        {isFocusing && (
          <Box flexDirection={isWide ? 'column' : 'row'} alignItems={isWide ? 'flex-start' : 'center'} gap={1}>
            <Input key={`thought-new-${thoughts.at(-1)?.id ?? ''}`} placeholder="Note a distraction" submitLabel="save" onSubmit={text => void catchUp($, (now, at) => addThought(now, text, at))} />
            {thoughts.length > 0 && <Text dimColor>{thoughts.length} saved for your break.</Text>}
          </Box>
        )}
        {!isFocusing && thoughts.length > 0 && <Text dimColor>{thoughts.length === 1 ? '1 saved thought' : `${thoughts.length} saved thoughts`} to look at, under Tasks.</Text>}
        <Select
          key="method"
          label="Method"
          value={method}
          options={(Object.keys(METHODS) as Method[]).map(value => ({ value, label: METHODS[value].label }))}
          onSelect={value => void catchUp($, (now, at) => (value === now.method ? now : setMethod(now, value as Method, at)))}
        />
        {/* Only where there is room for it: the thoughts come first. */}
        {!isFocusing && isWide && thoughts.length === 0 && <Text dimColor>{METHODS[method].about}</Text>}
        <Box alignItems="center" justifyContent="space-between" gap={1}>
          <Text>Start the next part by itself</Text>
          <Button key="auto" label={isAutoNext ? 'On' : 'Off'} onPress={() => catchUp($, now => ({ ...now, isAutoNext: !now.isAutoNext }))} />
        </Box>
      </Box>
    </Box>
  )
}

export async function drawTasks($: EngineInterface, table: Table, isWide: boolean) {
  const { Box, Button, Input, Text } = table
  const { current, now } = await readFocus($)
  const { tasks, task, frog, thoughts } = current
  const timer = timerNow(current, now)
  const isFocusing = timer.phase === 'focus' && (timer.isRunning || timer.spent > 0)
  const left = tasks.filter(({ isDone }) => !isDone)
  const size = several(isWide)
  const list = await pageOf($, 'tasks', inOrder(current), size)
  const later = await pageOf($, 'thoughts', thoughts, size)
  // During a round the thoughts stay out of sight, as they are there to be forgotten.
  const isSplit = isWide && thoughts.length > 0

  return (
    <Box {...halves(isWide)}>
      <Box flexDirection="column" gap={1} minWidth={0} width={isSplit ? '50%' : '100%'}>
        <Box alignItems="center" justifyContent="space-between" gap={1}>
          {/* A new address for each task added, so the field comes back empty. */}
          <Input
            key={`task-new-${tasks.at(-1)?.id ?? ''}`}
            placeholder="Add a task"
            submitLabel="add"
            onSubmit={async text => {
              await catchUp($, (now, at) => addTask(now, text, at))
              // The new one comes after those still to do.
              await turnTo($, 'tasks', Math.floor(left.length / size))
            }}
          />
          {drawPager($, table, list)}
        </Box>
        {list.shown.map(({ id, name, rounds, isDone }) => (
          <Box key={`task-${id}`} alignItems="center" justifyContent="space-between" gap={1}>
            <Box alignItems="center" gap={1} flexShrink={1} minWidth={0}>
              <Button key={`mark-${id}`} plain label={isDone ? '☑' : '☐'} onPress={() => catchUp($, now => markTask(now, id))} />
              {id === frog && <Button key={`frog-${id}`} plain label="🐸" onPress={() => catchUp($, now => toggleFrog(now, id))} />}
              {isDone || id === task ? (
                <Text bold={id === task} dimColor={isDone} strikethrough={isDone} wrap="truncate-end">{name}</Text>
              ) : (
                <Button key={`pick-${id}`} plain label={name} onPress={() => catchUp($, now => pickTask(now, id))} />
              )}
            </Box>
            <Box alignItems="center" gap={1} flexShrink={0}>
              {rounds > 0 && <Text dimColor>{rounds === 1 ? '1 round' : `${rounds} rounds`}</Text>}
              {!isDone && id !== frog && <Button key={`frog-${id}`} plain dimColor label="Frog" onPress={() => catchUp($, now => toggleFrog(now, id))} />}
              <Button key={`drop-${id}`} plain dimColor label="Remove" onPress={() => catchUp($, now => removeTask(now, id))} />
            </Box>
          </Box>
        ))}
        {left.length > 1 && <Text dimColor>{frog === '' ? 'Click a task to work on it. Frog puts the hardest first.' : 'Click a task to work on it, or 🐸 to unmark it.'}</Text>}
      </Box>
      {thoughts.length > 0 && (
        <Box {...half(isWide)}>
          <Box alignItems="center" justifyContent="space-between" gap={1}>
            <Text bold>Distractions</Text>
            {!isFocusing && drawPager($, table, later)}
          </Box>
          {isFocusing && <Text dimColor>{thoughts.length} saved for your break.</Text>}
          {!isFocusing &&
            later.shown.map(({ id, text }) => (
              <Box key={`thought-${id}`} alignItems="center" justifyContent="space-between" gap={1}>
                <Box flexShrink={1} minWidth={0}>
                  <Text wrap="truncate-end">{text}</Text>
                </Box>
                <Box alignItems="center" gap={1} flexShrink={0}>
                  <Button key={`keep-${id}`} plain label="Make a task" onPress={() => catchUp($, (now, at) => keepThought(now, id, at))} />
                  <Button key={`forget-${id}`} plain dimColor label="Remove" onPress={() => catchUp($, now => removeThought(now, id))} />
                </Box>
              </Box>
            ))}
        </Box>
      )}
    </Box>
  )
}

/** A playlist opens on its page, where its own play button starts it, so that is brought into view. */
async function start($: EngineInterface, track: Track) {
  await play($, linkTo(track), track.title)

  if (track.kind === 'list') await show($)
}

export async function drawMusic($: EngineInterface, table: Table, sound: Sound, change: (edit: (now: Choices) => Choices) => Promise<void>, isWide: boolean) {
  const { Box, Button, Input, Link, Select, Text } = table
  const list = await readPlaylist($)
  const said = await readNote($)
  const all = linkToAll(list)
  const { tab, title: heard, problem } = await readPlaying($)
  const size = several(isWide)
  const songs = await pageOf($, 'songs', list, size)

  return (
    <Box {...halves(isWide)}>
      <Box {...half(isWide)}>
        <Select
          key="sound"
          label="Sounds in the app"
          value={sound}
          options={(Object.keys(SOUNDS) as Sound[]).map(value => ({ value, label: SOUNDS[value].label }))}
          onSelect={value => void change(now => ({ ...now, sound: value as Sound }))}
        />
        {sound !== 'none' && <Text dimColor>To hear it, turn on the speaker in this session's title bar.</Text>}
        {list.length > 0 && <Text dimColor>Click a title to play it here. YouTube may play ads.</Text>}
      </Box>
      <Box {...half(isWide)}>
        <Box alignItems="center" justifyContent="space-between" gap={1}>
          <Input
            key={`link-new-${list.length}`}
            placeholder="Paste a YouTube link"
            submitLabel="add"
            onSubmit={async text => {
              await addTracks($, text)
              await turnTo($, 'songs', Math.floor(list.length / size))
            }}
          />
          {drawPager($, table, songs)}
        </Box>
        {said !== '' && <Text>{said}</Text>}
        {tab !== '' && (
          <Box alignItems="center" justifyContent="space-between" gap={1}>
            <Box flexShrink={1} minWidth={0}>
              <Text bold wrap="truncate-end">Playing: {heard}</Text>
            </Box>
            <Box gap={1} flexShrink={0}>
              <Button key="show-video" label="Show video" onPress={() => show($)} />
              <Button key="hush" label="Stop" onPress={() => hush($)} />
            </Box>
          </Box>
        )}
        {problem !== '' && <Text color="error">{problem}</Text>}
        {all !== undefined && (
          <Box alignItems="center" gap={2}>
            {tab === '' && <Button key="play-all" variant="primary" label="Play all" onPress={() => play($, all, 'all videos')} />}
            <Link href={all} label="Play all in your own browser" />
          </Box>
        )}
        {songs.shown.map((track, i) => (
          <Box key={`track-${track.id}`} alignItems="center" justifyContent="space-between" gap={1}>
            <Box flexShrink={1} minWidth={0}>
              <Button key={`play-${track.id}`} plain label={track.kind === 'list' ? `${track.title} (playlist)` : track.title} onPress={() => start($, track)} />
            </Box>
            <Box alignItems="center" gap={1} flexShrink={0}>
              {songs.page * size + i > 0 && (
                <Button
                  key={`up-${track.id}`}
                  plain
                  dimColor
                  label="Up"
                  onPress={() => catchUpMusic($, now => moveUp(now, track.id))}
                />
              )}
              <Button key={`cut-${track.id}`} plain dimColor label="Remove" onPress={() => catchUpMusic($, now => now.filter(({ id }) => id !== track.id))} />
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
