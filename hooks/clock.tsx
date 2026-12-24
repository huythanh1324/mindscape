import type { ClientModule } from 'claude-code'

// The time in the row above the message box. It counts by itself between
// drawings, and each drawing, one a minute at least, sets it right again.

export type ClockProps = {
  /** When this was drawn; another value starts the count from `seconds` again. */
  at: number
  /** Seconds left, or passed when it counts up. */
  seconds: number
  isDown: boolean
  isRunning: boolean
}

type Count = { at: number; ticks: number }

const Clock: ClientModule<ClockProps, Count> = ({ at, seconds, isDown, isRunning }, surface) => {
  const { Text } = surface.elements

  if (surface.state === undefined) {
    surface.every(1000, () => {
      const { state } = surface
      if (state !== undefined) surface.setState({ ...state, ticks: state.ticks + 1 })
    })
  }
  if (surface.state?.at !== at) surface.setState({ at, ticks: 0 })
  const ticks = isRunning && surface.state?.at === at ? surface.state.ticks : 0
  const shown = isDown ? Math.max(0, Math.ceil(seconds - ticks)) : Math.floor(seconds + ticks)

  return (
    <Text bold tabular>
      {`${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, '0')}`}
    </Text>
  )
}

export default Clock
