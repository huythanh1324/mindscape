import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Playing } from '../types'

// YouTube plays in the desktop app's own browser, beside the chat or out of
// sight. Only a press of the person's starts, shows or stops it, and only the
// tab this opened is touched, never one of theirs.

const NOTHING: Playing = { tab: '', title: '', problem: '' }
const playing = atom({ plugin: 'mindscape', key: 'playing' } as const, NOTHING, { shape: 'playing-1' })

const ABSENT = "This app has no browser of its own to play in. Use the link to your browser below."

export async function readPlaying($: EngineInterface): Promise<Playing> {
  return await read($, playing)
}

/** What a tool of the app's answers, or undefined where it has no such tool or refuses. */
async function ask($: EngineInterface, tool: `${string}__${string}`, input: Record<string, string> = {}): Promise<string | undefined> {
  try {
    const { deny, isError, text } = await $.tool.call({ tool: `mcp__${tool}`, ...input })

    return deny !== undefined || isError ? undefined : (text ?? '')
  } catch (error) {
    $.ui.log(String(error))

    return undefined
  }
}

/** Whether the tab is still open, and still on YouTube. */
async function isOurs($: EngineInterface, tab: string): Promise<boolean> {
  if (tab === '') return false
  const text = await ask($, 'Claude_Browser__tabs_context')
  const listed = text?.match(/\{[^{}]*\}/g) ?? []

  return listed.some(entry => entry.includes(`"tabId": "${tab}"`) && /"origin": "https:\/\/(?:www\.)?youtube\.com"/.test(entry))
}

/** Plays a YouTube link in the app's browser, in the tab that played the last one. */
export async function play($: EngineInterface, url: string, title: string) {
  const { tab } = await read($, playing)
  const isAgain = await isOurs($, tab)
  const text = isAgain ? await ask($, 'Claude_Browser__navigate', { tabId: tab, url }) : await ask($, 'Claude_Browser__preview_start', { url })
  const opened = isAgain ? tab : (/"tabId": "([^"]+)"/.exec(text ?? '')?.[1] ?? '')
  await update($, playing, () => (text === undefined || opened === '' ? { ...NOTHING, problem: ABSENT } : { tab: opened, title, problem: '' }))
}

/** Brings the video into view beside the chat. */
export async function show($: EngineInterface) {
  const { tab } = await read($, playing)

  if (!(await isOurs($, tab))) return void (await update($, playing, () => NOTHING))
  await ask($, 'Claude_Browser__tabs_select', { tabId: tab })
  await ask($, 'ccd_view__show_pane', { pane: 'preview' })
}

/** Ends the music by closing its tab. */
export async function hush($: EngineInterface) {
  const { tab } = await read($, playing)

  if (await isOurs($, tab)) await ask($, 'Claude_Browser__tabs_close', { tabId: tab })
  await update($, playing, () => NOTHING)
}
