import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, PluginOptions } from 'claude-code'

import type { Loop, NowPlaying } from '../types'

const now = atom({ plugin: 'jukebox', key: 'now' } as const, null)
// Animation step of the equalizer icon, bumped by a timer that only runs while a track plays.
const frame = atom({ plugin: 'jukebox', key: 'frame' } as const, 0)

// The MPRIS players, in the order the band prefers them when several run and none plays.
// Keep in step with the players of each service under lib/services/.
const BUSES = ['org.mpris.MediaPlayer2.deezer', 'org.mpris.MediaPlayer2.deezer_tui']
const OBJECT = '/org/mpris/MediaPlayer2'
const PLAYER = 'org.mpris.MediaPlayer2.Player'
// Track changes and play/pause come as PropertiesChanged; start and quit as NameOwnerChanged.
const MATCHES = [
  `type='signal',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path='${OBJECT}'`,
  ...BUSES.map(bus => `type='signal',member='NameOwnerChanged',arg0='${bus}'`),
]
// Five one-cell glyphs padded to three cells each, for a wider click target.
// U+FE0E asks for the text form, so the media symbols do not turn into colour emoji.
const BUTTONS_COLUMNS = 15
const NEXT_LOOP: Record<Loop, Loop> = { None: 'Playlist', Playlist: 'Track', Track: 'None' }

const LEVELS = '▁▂▃▄▅▆▇█'
export const EQ_TICK_MS = 160

type IconFrame = (step: number, playing: boolean) => string

// Height of bar i at a step, 0..1, out of phase with the other bars.
const wave = (step: number, i: number): number =>
  (Math.sin(step * (0.9 + i * 0.37) + i * 2.1) * Math.sin(step * 0.31 + i) + 1) / 2

// Braille dots, bottom to top, of the left and right column of a cell.
const BRAILLE_LEFT = [0x40, 0x44, 0x46, 0x47]
const BRAILLE_RIGHT = [0x80, 0xa0, 0xb0, 0xb8]
const braille = (barCount: number): IconFrame => (step, playing) => {
  const height = (i: number) => (i >= barCount ? 0 : playing ? 1 + Math.round(wave(step, i) * 3) : 1)
  let cells = ''
  for (let i = 0; i < barCount; i += 2) {
    const [l, r] = [height(i), height(i + 1)]
    cells += String.fromCodePoint(0x2800 + (l ? BRAILLE_LEFT[l - 1] : 0) + (r ? BRAILLE_RIGHT[r - 1] : 0))
  }
  return cells
}
const blocks = (barCount: number): IconFrame => (step, playing) =>
  Array.from({ length: barCount }, (_, i) => LEVELS[playing ? Math.round(wave(step, i) * 7) : 0]).join('')
const cycle = (frames: string, every: number): IconFrame => (step, playing) =>
  playing ? frames[Math.floor(step / every) % frames.length] : frames[0]

// Icon styles of the `icon` option; keep in step with its options in plugin.json.
export const ICONS: Record<string, IconFrame> = {
  braille: braille(3),
  'braille-4': braille(4),
  'braille-2': braille(2),
  blocks: blocks(3),
  'blocks-2': blocks(2),
  pulse: (step, playing) => LEVELS[playing ? Math.round(Math.abs(Math.sin(step * 0.5)) * 7) : 0],
  quadrants: cycle('▖▌▛▜▐▗', 1),
  notes: cycle('♪♫', 3),
}
export const DEFAULT_ICON = 'braille'
// Style picked in the plugin config, read by the icons pane to mark it.
export let selectedIcon = DEFAULT_ICON

type Placement = 'left' | 'center' | 'right'
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const

// Module state: a reload drops it, and the next turn starts the watcher again.
let watching = false
let queue: Promise<void> = Promise.resolve()
let lastRefresh = 0
let ticker: ReturnType<typeof setInterval> | undefined

// One render per tick, so the timer stops as soon as nothing plays.
function syncTicker($: EngineInterface, playing: boolean): void {
  if (playing && ticker === undefined) {
    ticker = setInterval(() => void Promise.resolve(update($, frame, n => n + 1)).catch(() => undefined), EQ_TICK_MS)
  } else if (!playing && ticker !== undefined) {
    clearInterval(ticker)
    ticker = undefined
  }
}

async function getProperty($: EngineInterface, bus: string, name: string): Promise<any> {
  const { exitCode, stdout } = await $.process.run(
    ['busctl', '--user', '--json=short', 'get-property', bus, OBJECT, PLAYER, name],
    { timeoutMs: 2000 },
  )
  return exitCode === 0 ? JSON.parse(stdout).data : undefined
}

async function readPlayer($: EngineInterface, bus: string): Promise<NowPlaying | null> {
  const [meta, status, shuffle, loop] = await Promise.all([
    getProperty($, bus, 'Metadata'),
    getProperty($, bus, 'PlaybackStatus'),
    getProperty($, bus, 'Shuffle'),
    getProperty($, bus, 'LoopStatus'),
  ])
  const title = meta?.['xesam:title']?.data
  if (!title) return null
  const artists: string[] = meta['xesam:artist']?.data ?? []
  return {
    bus,
    title,
    artist: artists.join(', '),
    isPlaying: status === 'Playing',
    isShuffled: shuffle === true,
    loop: loop === 'Playlist' || loop === 'Track' ? loop : 'None',
  }
}

// The playing player wins, then the first one with a track loaded.
async function readPlayers($: EngineInterface): Promise<NowPlaying | null> {
  const all = await Promise.all(BUSES.map(bus => readPlayer($, bus).catch(() => null)))
  return all.find(p => p?.isPlaying) ?? all.find(p => p !== null) ?? null
}

// Serialised so that a burst of signals lands in order, the last read winning.
function refresh($: EngineInterface): void {
  lastRefresh = Date.now()
  queue = queue.then(async () => {
    const next = await readPlayers($)
    await update($, now, () => next)
    syncTicker($, next?.isPlaying === true)
  }).catch(() => undefined)
}

export function watch($: EngineInterface): void {
  if (watching) return
  watching = true
  refresh($)
  void (async () => {
    try {
      const argv = ['busctl', '--user', 'monitor', '--json=short', ...MATCHES.flatMap(m => ['--match', m])]
      for await (const _ of $.process.spawn({ argv })) refresh($)
    } catch {
      // busctl missing or refused: the band stays as last read.
    } finally {
      watching = false
    }
  })()
}

function send($: EngineInterface, bus: string, method: 'Previous' | 'PlayPause' | 'Next'): Promise<unknown> {
  return $.process.run(['busctl', '--user', 'call', bus, OBJECT, PLAYER, method], { timeoutMs: 2000 }).catch(() => undefined)
}

// deezer-tui emits no PropertiesChanged for Shuffle and LoopStatus and applies writes
// asynchronously, so read back a moment after a write.
const READ_BACK_MS = 300

async function setProperty($: EngineInterface, name: string, type: 'b' | 's', value: (t: NowPlaying) => string): Promise<void> {
  const track = await read($, now)
  if (track === null) return
  await $.process
    .run(['busctl', '--user', 'set-property', track.bus, OBJECT, PLAYER, name, type, value(track)], { timeoutMs: 2000 })
    .catch(() => undefined)
  setTimeout(() => refresh($), READ_BACK_MS)
}

export function registerBand(on: On, options: PluginOptions): void {
  const placement = (['left', 'center', 'right'].includes(String(options.placement)) ? options.placement : 'right') as Placement
  const buttonsLeft = options.buttons !== 'right'
  selectedIcon = String(options.icon) in ICONS ? String(options.icon) : DEFAULT_ICON
  const icon = ICONS[selectedIcon]
  const width = Math.max(20, Number(options.width) || 50)
  watching = false
  if (ticker !== undefined) clearInterval(ticker)
  ticker = undefined

  // session.start is not raised again after a hot reload or when busctl dies.
  on('prompt.submit', async ($, e, next) => {
    watch($)
    return next(e)
  })

  // /clear raises no session.start and may empty the atom: re-read while the band is empty, at most every 2 s.
  const EMPTY_RETRY_MS = 2000

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const track = await read($, now)
    const step = await read($, frame)
    if (track === null) {
      if (Date.now() - lastRefresh > EMPTY_RETRY_MS) {
        watch($)
        refresh($)
      }
      return next(e)
    }
    if (e.props.hasSurvey) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const columns = Math.min(width, e.props.bodyColumns)
    const label = track.artist ? `${track.title} — ${track.artist}` : track.title

    const buttons = (
      <Box key="buttons" flexShrink={0} width={BUTTONS_COLUMNS}>
        <Button key="prev" label=" ⏮︎ " plain onPress={() => send($, track.bus, 'Previous')} />
        <Button key="toggle" label={track.isPlaying ? ' ⏸︎ ' : ' ▶︎ '} plain onPress={() => send($, track.bus, 'PlayPause')} />
        <Button key="next" label=" ⏭︎ " plain onPress={() => send($, track.bus, 'Next')} />
        <Button key="shuffle" label=" ⤮ " plain dimColor={!track.isShuffled} onPress={() => setProperty($, 'Shuffle', 'b', t => String(!t.isShuffled))} />
        <Button key="repeat" label={track.loop === 'Track' ? ' ⟳¹' : ' ⟳ '} plain dimColor={track.loop === 'None'}
          onPress={() => setProperty($, 'LoopStatus', 's', t => NEXT_LOOP[t.loop])} />
      </Box>
    )
    const title = (
      <Box key="title" flexShrink={0} width={columns - BUTTONS_COLUMNS - 1}>
        <Text dimColor={!track.isPlaying} wrap="truncate-end">
          {icon(step, track.isPlaying)} {label}
        </Text>
      </Box>
    )

    return (
      <Box width={e.props.bodyColumns} justifyContent={JUSTIFY[placement]}>
        <Box width={columns} flexShrink={0} gap={1}>
          {buttonsLeft ? [buttons, title] : [title, buttons]}
        </Box>
      </Box>
    )
  })
}
