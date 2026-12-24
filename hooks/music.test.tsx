import { expect, test } from 'claude-code/testing'

import { linkToAll, readLink } from './music'
import { openCard, START, world } from './test-world'

const FILE = 'C:/Users/sam/.claude/mindscape/music.json'

test('every kind of YouTube link is read, and nothing else', () => {
  const video = { id: 'jfKfPfyJRdk', kind: 'video' }
  for (const link of ['https://www.youtube.com/watch?v=jfKfPfyJRdk', 'youtube.com/watch?app=desktop&v=jfKfPfyJRdk&t=30s', 'https://youtu.be/jfKfPfyJRdk?si=abc', 'https://m.youtube.com/live/jfKfPfyJRdk?feature=share', 'https://www.youtube.com/shorts/jfKfPfyJRdk', 'https://music.youtube.com/watch?v=jfKfPfyJRdk&list=RDAMVM1', 'https://www.youtube.com/embed/jfKfPfyJRdk#x']) expect(readLink(link)).toEqual(video)
  expect(readLink('https://www.youtube.com/playlist?list=PLabc_123-x')).toEqual({ id: 'PLabc_123-x', kind: 'list' })
  for (const link of ['', 'hello', 'https://example.com/watch?v=jfKfPfyJRdk', 'https://youtube.com.evil.test/watch?v=jfKfPfyJRdk', 'https://www.youtube.com/@channel', 'https://www.youtube.com/watch?v=short', 'javascript:alert(1)']) expect(readLink(link)).toBeUndefined()
})

test('links are added with their titles, reordered, played as one queue and removed', async ($, on) => {
  const { files, clock, sky } = world(on)
  await $.session.start(START)
  const panel = await openCard($, 'music')
  expect(sky.asked).toEqual([])
  await panel.input({ key: 'link-new-0', text: 'https://youtu.be/jfKfPfyJRdk https://youtu.be/aqz-KE-bpKQ https://www.youtube.com/playlist?list=PLabc_123 nonsense https://youtu.be/aaaaaaaaaaa' } as never)
  await clock.settle()
  const saved = () => JSON.parse(files.get(FILE)!)
  expect(saved()).toEqual([
    { id: 'jfKfPfyJRdk', kind: 'video', title: 'Title of jfKfPfyJRdk' },
    { id: 'aqz-KE-bpKQ', kind: 'video', title: 'Title of aqz-KE-bpKQ' },
    { id: 'PLabc_123', kind: 'list', title: 'Title of PLabc_123' },
  ])
  expect(await panel.find({ type: 'Text', text: "Added 3 links. 2 links didn't lead to a YouTube video or playlist." })).toBeDefined()
  await panel.press({ key: 'up-aqz-KE-bpKQ' })
  expect(linkToAll(saved())).toBe('https://www.youtube.com/watch_videos?video_ids=aqz-KE-bpKQ,jfKfPfyJRdk')
  expect(JSON.stringify(await panel.find({ type: 'Link' }))).toMatch(/video_ids=aqz-KE-bpKQ,jfKfPfyJRdk/)

  await panel.input({ key: 'link-new-3', text: 'https://youtu.be/jfKfPfyJRdk' } as never)
  await clock.settle()
  expect(await panel.find({ type: 'Text', text: '1 link already in the list.' })).toBeDefined()
  for (const { id } of saved()) await panel.press({ key: `cut-${id}` })
  expect(saved()).toEqual([])
  expect(await panel.find({ type: 'Link' })).toBeUndefined()
})

test('offline, a link is still kept', async ($, on) => {
  const { files, clock, sky } = world(on)
  sky.code = undefined
  await $.session.start(START)
  const panel = await openCard($, 'music')
  await panel.input({ key: 'link-new-0', text: 'https://youtu.be/jfKfPfyJRdk' } as never)
  await clock.settle()
  expect(JSON.parse(files.get(FILE)!)[0].title).toBe('YouTube video')
})

test('a sound is chosen, saved and set, and the background stays', async ($, on) => {
  const { settings, clock, themes } = world(on)
  await $.session.start(START)
  const panel = await openCard($, 'music')

  for (const sound of ['calm', 'rain', 'waves', 'noise', 'none']) {
    const { length } = themes
    await panel.select({ key: 'sound', value: sound })
    await clock.settle()
    expect(settings().sound).toBe(sound)
    expect(themes.length).toBe(length + 1)
    expect(themes.at(-1)).toEqual(themes[0])
  }
})

const TRACKS = JSON.stringify([
  { id: 'jfKfPfyJRdk', kind: 'video', title: 'Lofi' },
  { id: 'PLabc_123', kind: 'list', title: 'Jazz' },
])

test('a song plays in the app out of sight, the next one in the same tab, until stopped', async ($, on) => {
  const { files, browser } = world(on)
  files.set(FILE, TRACKS)
  await $.session.start(START)
  // Nothing of the browser is touched before a press.
  expect(browser.asked).toEqual([])
  const panel = await openCard($, 'music')
  await panel.press({ key: 'play-jfKfPfyJRdk' })
  expect(browser.asked).toEqual(['preview_start https://www.youtube.com/watch?v=jfKfPfyJRdk'])
  expect(await panel.find({ type: 'Text', text: 'Playing: Lofi' })).toBeDefined()

  await panel.press({ key: 'play-PLabc_123' })
  expect(browser.asked.slice(1)).toEqual(['tabs_context', 'navigate t1 https://www.youtube.com/playlist?list=PLabc_123', 'tabs_context', 'tabs_select t1', 'show_pane'])
  await panel.press({ key: 'hush' })
  expect([browser.asked.at(-1), browser.tabs.size]).toEqual(['tabs_close t1', 0])
  expect(await panel.find({ key: 'hush' })).toBeUndefined()

  await panel.press({ key: 'play-all' })
  expect(browser.asked.at(-1)).toBe('preview_start https://www.youtube.com/watch_videos?video_ids=jfKfPfyJRdk')
})

test('a tab the person took elsewhere, or closed, is left alone', async ($, on) => {
  const { files, browser } = world(on)
  files.set(FILE, TRACKS)
  await $.session.start(START)
  const panel = await openCard($, 'music')
  await panel.press({ key: 'play-jfKfPfyJRdk' })
  browser.tabs.set('t1', 'https://example.com')
  await panel.press({ key: 'play-jfKfPfyJRdk' })
  expect(browser.asked.at(-1)).toMatch(/^preview_start/)
  browser.tabs.set('t2', 'https://example.com')
  await panel.press({ key: 'hush' })
  expect(browser.asked.some(asked => asked.startsWith('tabs_close'))).toBe(false)
  expect(await panel.find({ key: 'hush' })).toBeUndefined()
})

test("where the app has no browser, it says so and keeps the link to the person's own", async ($, on) => {
  const { files, browser } = world(on)
  browser.isThere = false
  files.set(FILE, TRACKS)
  await $.session.start(START)
  const panel = await openCard($, 'music')
  await panel.press({ key: 'play-all' })
  expect(await panel.find({ type: 'Text', text: /no browser of its own/ })).toBeDefined()
  expect(await panel.find({ type: 'Link' })).toBeDefined()
  expect(await panel.find({ key: 'play-all' })).toBeDefined()
})
