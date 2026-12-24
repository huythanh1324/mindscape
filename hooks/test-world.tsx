// What the tests share: the session beneath the mod, made up.
import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { AgentInfo, On } from 'claude-code'

export const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
export const BACKDROP = {
  plugin: 'mindscape',
  component: 'Backdrop',
  requestId: 'backdrop',
  props: { scene: 'mindscape', plugin: 'mindscape', glass: { blur: 0, tint: '#0a1026', opacity: 0.8 }, overrideColorScheme: 'dark' },
} as const
/** The place above the message box, `columns` wide. */
const above = (columns: number) => ({ plugin: 'mindscape', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: columns, scroll: { offset: 0, bodyRows: 19 }, view: {} } }) as const

/** Mounts what stands above the message box. */
export const mountRow = ($: Engine, columns = 90) => $.ui.mount(above(columns))

export const run = ($: Engine, command: string) => $.command.run({ command, args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })

/** Opens the card on one of its tabs, and mounts it. */
export async function openCard($: Engine, tab: 'focus' | 'tasks' | 'music' | 'background' | 'settings', columns = 90) {
  await run($, 'mindscape-wallpaper')
  const card = await mountRow($, columns)
  await card.press({ key: `tab-${tab}` })

  return card
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))

/** A redrawn image, as the Windows side prints it. */
const DRAWN = { width: 100, height: 60, shapes: [['#3c8cdc', 'M0 0l100 0 0 60-100 0z'], ['#328228', 'M0 40l100 0 0 20-100 0z']] }

/** What lies beneath the mod: a clock, a disk, and Windows, whose file window answers `picks` in turn. */
export function world(on: On, picks: (string | undefined)[] = [], image = { exitCode: 0, stdout: JSON.stringify({ full: DRAWN, thumb: DRAWN }), isEndless: false }, hour = 12, isTaken = false) {
  const files = new Map<string, string>()
  const themes: unknown[] = []
  /** The helper agents the session lists. */
  const agents: AgentInfo[] = []
  const tidy = (path: string) => path.replaceAll('\\', '/')
  const clock = mock.clock(on, { now: new Date(2026, 11, 23, hour, 0).getTime() })
  mock.env(on, { OS: 'Windows_NT', USERPROFILE: 'C:\\Users\\sam' })
  on('theme.set', (_, e) => {
    themes.push(e.backdrop)

    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: agents }))
  on('command.register', () => (isTaken ? { deny: 'taken' } : { value: { command: 'mindscape-wallpaper' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__mindscape__${e.name}` } }))
  /** What the mod has sent to the chat. */
  const said: string[] = []
  on('prompt.submit', (_, e) => {
    if (e.origin.kind === 'plugin') said.push(e.text)

    return { text: e.text }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const closed: string[] = []
  on('ui.close', (_, e) => {
    closed.push(e.id)

    return { value: undefined }
  })
  on('ui.log', () => ({ value: undefined }))
  // Nothing of the engine's own stands above the message box.
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)

    return <Box />
  })
  const heard: string[] = []
  on('ui.toast', (_, e) => {
    heard.push(String(e.text))

    return { value: undefined }
  })
  on('ui.notify', () => ({ value: { isSent: true, channel: 'client' } }))
  on('audio.play', () => ({ value: undefined }))
  on('fs.read', (_, e) => {
    const text = files.get(tidy(e.path))

    return text === undefined ? { deny: 'ENOENT' } : { value: text }
  })
  on('fs.write', (_, e) => {
    files.set(tidy(e.path), e.text)

    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    files.delete(tidy(e.path))

    return { value: undefined }
  })
  const opened: (string | undefined)[] = []
  on('process.run', (_, e) => {
    if (e.argv.at(-1)?.includes('Start-Process')) opened.push(e.init?.env?.FOCUS_LINK)
    const isPick = e.argv.at(-1)?.includes('OpenFileDialog')

    if (!isPick && image.isEndless) return new Promise<never>(() => {})
    const path = isPick ? picks.shift() : undefined
    const stdout = isPick ? (path === undefined ? '' : toBase64(new TextEncoder().encode(path))) : image.stdout

    return { value: { exitCode: isPick ? 0 : image.exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  // Where the internet address leads, and the weather there; undefined, the network is down.
  const sky: { code: number | undefined; offset: number; asked: string[] } = { code: 61, offset: new Date(2026, 11, 23).getTimezoneOffset() * -60, asked: [] }
  on('http.fetch', (_, e) => {
    sky.asked.push(e.url)

    if (sky.code === undefined) return { deny: 'offline' }

    if (e.url.includes('youtube')) {
      const isMissing = e.url.includes('aaaaaaaaaaa')

      return { value: { status: isMissing ? 400 : 200, ok: !isMissing, headers: {}, text: isMissing ? 'Bad Request' : JSON.stringify({ title: `Title of ${/(?:v|list)%3D([\w-]+)/.exec(e.url)?.[1]}` }) } }
    }
    const at = (hour: number, minute: number) => new Date(2026, 11, 23, hour, minute).getTime() / 1000
    const body = e.url.includes('geojs')
      ? { city: 'Singapore', country: 'Singapore', latitude: '1.28967', longitude: '103.85007', ip: '203.0.113.7' }
      : { utc_offset_seconds: sky.offset, current: { weather_code: sky.code }, daily: { sunrise: [at(8, 20)], sunset: [at(16, 50)] } }

    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  // The app's browser: its tabs by id, and every call made to it.
  const browser: { isThere: boolean; tabs: Map<string, string>; asked: string[] } = { isThere: true, tabs: new Map(), asked: [] }
  on('tool.call', (_, e) => {
    const { tool, url, tabId } = e as { tool: string; url?: string; tabId?: string }
    const name = tool.split('__').at(-1)!
    browser.asked.push([name, tabId, url].filter(Boolean).join(' '))

    if (tool === 'Bash') return { result: 'failed', text: 'failed', isError: true }

    if (!browser.isThere) return { deny: 'no such tool' }

    if (name === 'preview_start') browser.tabs.set(`t${browser.tabs.size + 1}`, 'https://youtube.com')

    if (name === 'tabs_close') browser.tabs.delete(tabId!)
    const text = name === 'preview_start' ? `{\n  "serverId": "x",\n  "tabId": "${[...browser.tabs.keys()].at(-1)}"\n}\nBrowser pane opened.` : name === 'tabs_context' ? JSON.stringify({ browserOpen: true, tabs: [...browser.tabs].map(([tabId, origin]) => ({ tabId, origin, isActive: true })) }, null, 2) : 'ok'

    return { result: text, text }
  })
  const settings = () => JSON.parse(files.get('C:/Users/sam/.claude/mindscape/settings.json') ?? '{}')

  return { said, agents, files, themes, clock, settings, sky, heard, closed, opened, browser }
}
