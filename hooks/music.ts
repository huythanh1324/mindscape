import type { EngineInterface, ThemeSound } from 'claude-code'

import type { Sound, Track } from '../types'

// Two kinds of music: soft sounds the app makes itself, and the person's own
// YouTube links. A mod has no video player, so those play in a browser: the
// app's own (player.ts), or the person's.

export const MOST_TRACKS = 50

const isId = (text: string | undefined): text is string => text !== undefined && /^[\w-]{11}$/.test(text)

/** The video or playlist a link leads to. A video inside a playlist is taken as the video. */
export function readLink(link: string): Pick<Track, 'id' | 'kind'> | undefined {
  const [, host, rest = ''] = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\/(\S*)$/i.exec(link.trim()) ?? []

  if (host === undefined) return undefined
  const [path = '', query = ''] = rest.split('#')[0]!.split('?')
  const asked = (name: string) => new RegExp(`(?:^|&)${name}=([\\w-]+)`).exec(query)?.[1]
  const video = host.toLowerCase() === 'youtu.be' ? path.split('/')[0] : (/^(?:shorts|live|embed)\/([^/]+)/.exec(path)?.[1] ?? asked('v'))

  if (isId(video)) return { id: video, kind: 'video' }
  const list = asked('list')

  return list === undefined ? undefined : { id: list.slice(0, 80), kind: 'list' }
}

export const linkTo = ({ id, kind }: Pick<Track, 'id' | 'kind'>) => (kind === 'video' ? `https://www.youtube.com/watch?v=${id}` : `https://www.youtube.com/playlist?list=${id}`)

/** The list with one of its links a place earlier. */
export function moveUp(tracks: Track[], id: string): Track[] {
  const at = tracks.findIndex(track => track.id === id)

  return at < 1 ? tracks : [...tracks.slice(0, at - 1), tracks[at]!, tracks[at - 1]!, ...tracks.slice(at + 1)]
}

/** One link that plays every video in turn, as YouTube's own queue. */
export function linkToAll(tracks: readonly Track[]): string | undefined {
  const ids = tracks.filter(({ kind }) => kind === 'video').map(({ id }) => id)

  return ids.length === 0 ? undefined : `https://www.youtube.com/watch_videos?video_ids=${ids.join(',')}`
}

/** The link's title from YouTube; undefined where there is no such video. */
export async function titleOf($: EngineInterface, track: Pick<Track, 'id' | 'kind'>): Promise<string | undefined> {
  const plain = track.kind === 'video' ? 'YouTube video' : 'YouTube playlist'

  try {
    const { ok, status, text } = await $.http.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(linkTo(track))}`, { timeoutMs: 10_000 })

    if (status === 400 || status === 404) return undefined
    const title = ok ? JSON.parse(text).title : undefined

    return typeof title === 'string' && title.trim() !== '' ? title.trim().slice(0, 120) : plain
  } catch {
    // Offline: the link is kept, and works once the network is back.
    return plain
  }
}

export const SOUNDS: Record<Sound, { label: string; sound?: ThemeSound }> = {
  none: { label: 'Off' },
  calm: {
    label: 'Calm music',
    sound: {
      ambience: {
        reverb: 0.6,
        layers: [
          { wave: 'sine', drone: true, notes: ['C3', 'G3'], gain: 0.16, tremolo: { hz: 0.07, depth: 0.5 } },
          { wave: 'triangle', drone: true, notes: ['E4'], gain: 0.05, filter: { type: 'lowpass', hz: 500, to: 900 }, tremolo: { hz: 0.05, depth: 0.8 } },
          { wave: 'bell', scatter: 0.28, notes: ['C5', 'D5', 'E5', 'G5', 'A5'], gain: 0.14, release: 3, pan: -0.25 },
          { wave: 'sine', scatter: 0.16, notes: ['G4', 'A4', 'C5', 'E5'], gain: 0.16, attack: 0.3, release: 3, pan: 0.25 },
        ],
      },
    },
  },
  rain: {
    label: 'Rain',
    sound: {
      ambience: {
        layers: [
          { wave: 'pink', drone: true, gain: 0.3, filter: { type: 'lowpass', hz: 3200 } },
          { wave: 'crackle', drone: true, gain: 0.22, filter: { type: 'highpass', hz: 900 } },
          { wave: 'brown', drone: true, gain: 0.2, tremolo: { hz: 0.06, depth: 0.4 } },
        ],
      },
    },
  },
  waves: {
    label: 'Lake waves',
    sound: {
      ambience: {
        layers: [
          { wave: 'brown', drone: true, gain: 0.4, tremolo: { hz: 0.09, depth: 0.7 } },
          { wave: 'pink', drone: true, gain: 0.16, filter: { type: 'lowpass', hz: 700, to: 2200 }, tremolo: { hz: 0.12, depth: 0.9 }, pan: 0.2 },
        ],
      },
    },
  },
  noise: { label: 'Brown noise', sound: { ambience: { layers: [{ wave: 'brown', drone: true, gain: 0.5 }] } } },
}
