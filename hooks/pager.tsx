import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface } from 'claude-code'

import type { List } from '../types'

// The app shows about fifteen lines of the card and no scrollbar, so a list
// shows a few of its items at a time, with buttons to turn to the rest.

const pages = atom({ plugin: 'mindscape', key: 'pages' } as const, { gallery: 0, tasks: 0, thoughts: 0, songs: 0 })

export type Paged<T> = { name: List; shown: T[]; page: number; last: number }

export async function turnTo($: EngineInterface, name: List, page: number) {
  await update($, pages, now => ({ ...now, [name]: Math.max(0, page) }))
}

/** The items on the page now showing. Removing items can leave fewer pages than that. */
export async function pageOf<T>($: EngineInterface, name: List, items: readonly T[], size: number): Promise<Paged<T>> {
  const last = Math.max(0, Math.ceil(items.length / size) - 1)
  const page = Math.min((await read($, pages))[name], last)

  return { name, shown: items.slice(page * size, (page + 1) * size), page, last }
}

/** The buttons that turn a list's pages; nothing where it has only one. */
export function drawPager($: EngineInterface, { Box, Button, Text }: Elements['desktop'], { name, page, last }: Paged<unknown>) {
  if (last === 0) return false

  return (
    <Box alignItems="center" gap={1} flexShrink={0}>
      {page > 0 && <Button key={`${name}-back`} label="Back" onPress={() => turnTo($, name, page - 1)} />}
      <Text dimColor>{page + 1} of {last + 1}</Text>
      {page < last && <Button key={`${name}-next`} label="Next" onPress={() => turnTo($, name, page + 1)} />}
    </Box>
  )
}
