/** Minutes after local midnight, 0 up to 1440. */
export type MinuteOfDay = number

/** How dark the glass behind the words is. */
export type Tint = 'none' | 'faint' | 'light' | 'half' | 'clear' | 'balanced' | 'strong'

/** What falls from the sky. */
export type Falling = 'none' | 'rain' | 'snow'

/** What the person chose to have over the background; `local`: what falls where they are. */
export type Weather = Falling | 'fireflies' | 'local'

/** The weather where the person is, as last looked up. Times are in milliseconds since 1970. */
export type Report = {
  at: number
  place: { name: string; latitude: string; longitude: string; at: number }
  falling: Falling
  /** Sunrise and sunset, by this computer's clock. */
  sun?: { rise: MinuteOfDay; set: MinuteOfDay }
  /** Whether the place keeps other hours than this computer, as behind a VPN. */
  isElsewhere: boolean
}

export type Local = { step: 'waiting' | 'known' | 'failed'; report?: Report }

/** What moves in a picture of the person's own; `camera`: only the view of it, slowly. */
export type Moving = 'both' | 'sky' | 'water' | 'camera'

/** A picture of the person's own. Without `moving` or `line`, it goes by what was found in it. */
export type Own = {
  id: string
  name: string
  moving?: Moving
  /** The waterline, from 0 at the top to 1: only what is under it ripples. */
  line?: number
  /** How it changes over the day; left out, as suits how it moves. */
  daylight?: Daylight
  /** How it shows the weather; left out, as suits how it moves. */
  weatherAs?: WeatherAs
  /** What it shows of what goes on; what is left out is as usual. */
  effects?: Effects
}

/** Day and night in full, a slightly different light by the hour, or always as it is. */
export type Daylight = 'full' | 'soft' | 'none'
/** Rain and snow fall over the picture, only change its light, or don't show. */
export type WeatherAs = 'falls' | 'light' | 'none'
/** Something that happens and passes. */
export type Moment = 'sent' | 'done' | 'edit' | 'search' | 'round'
/** What a picture may show for it. */
export type Effect = 'none' | 'wind' | 'birds' | 'star' | 'lantern' | 'fireworks' | 'glow'
export type Carried = 'leaves' | 'petals' | 'snow' | 'sparks'
export type Effects = Partial<Record<Moment, Effect>> & { wind?: Carried; working?: 'lights' | 'none'; failed?: 'shower' | 'none' }

/** What the person chose, the same in every session. */
export type Choices = {
  /** `lake`, or the id of a picture of theirs. */
  choice: string
  tint: Tint
  weather: Weather
  sound: Sound
  /** Whether the background changes with the time of day. */
  followsClock: boolean
  /** Whether anything in the background moves. */
  moves: boolean
  pictures: Own[]
}

/** What the app plays by itself while it is open. */
export type Sound = 'none' | 'calm' | 'rain' | 'waves' | 'noise'

/** A YouTube video or playlist of the person's. */
export type Track = { id: string; kind: 'video' | 'list'; title: string }

export type Method = 'pomodoro' | 'ratio' | 'deep' | 'flow'
export type Phase = 'focus' | 'rest' | 'long'

/** One part of a sitting. Times are in milliseconds. */
export type Timer = {
  phase: Phase
  isRunning: boolean
  /** When it last started or stopped running. */
  since: number
  /** How much of it had passed by then. */
  spent: number
  /** How long it is to last; null, until the person ends it. */
  length: number | null
  /** Rounds finished in this sitting. */
  round: number
  /** The day it belongs to, as 2026-12-23. */
  day: string
  /** Begun as just five minutes: those are still running, or over, with the person asked whether to go on. */
  trial?: 'running' | 'over'
}

export type Focus = {
  method: Method
  /** Whether the next part starts without being asked. */
  isAutoNext: boolean
  /** Whether the timer stays above the message box between sittings too, ready to start one. */
  isPinned: boolean
  timer: Timer
  tasks: { id: string; name: string; rounds: number; isDone: boolean }[]
  /** The id of the task in hand, or empty. */
  task: string
  /** The id of the hardest task, kept first until it is done, or empty. */
  frog: string
  /** Stray thoughts put aside during a round, for the break. */
  thoughts: { id: string; text: string }[]
  days: Record<string, { ms: number; rounds: number }>
}

/** What plays in the app's browser: its tab, or none, and why not when it could not. */
export type Playing = { tab: string; title: string; problem: string }

export type Tab = 'focus' | 'tasks' | 'music' | 'background' | 'settings'

/** The lists that show a page at a time. */
export type List = 'gallery' | 'tasks' | 'thoughts' | 'songs'

/** What the panel says about the image being added. */
export type Adding = { step: 'idle' | 'choosing' | 'converting' | 'failed'; text: string }

declare module 'claude-code' {
  interface PluginState {
    'mindscape': {
      /** The time the background is drawn for. */
      minute: MinuteOfDay
      choices: Shaped<Choices>
      adding: Shaped<Adding>
      /** The id of a new picture not yet used or discarded, else empty. */
      fresh: string
      local: Shaped<Local>
      /** 0 or 1, the other with each message sent: the lake ripples as it changes. */
      sent: number
      /** How many helper agents are at work in this session. */
      helpers: number
      /** What goes on in the session, a bit for each: see signs.ts. */
      signs: number
      tab: Tab
      /** Which page of each list shows, from 0. */
      pages: Record<List, number>
      /** Whether the card is open above the message box, in place of the timer's row. */
      isCardOpen: boolean
      playing: Shaped<Playing>
      focus: Shaped<Focus>
      drawnAt: number
      tracks: Shaped<Track[]>
      /** What became of the links last added. */
      note: string
    }
  }
}
