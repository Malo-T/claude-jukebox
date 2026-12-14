import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, PluginOptions } from 'claude-code'

import type { Loop, NowPlaying } from '../types'

const now = atom({ plugin: 'jukebox', key: 'now' } as const, null)
// Animation step of the equalizer icon, bumped by a timer that only runs while a track plays.
const frame = atom({ plugin: 'jukebox', key: 'frame' } as const, 0)

const OBJECT = '/org/mpris/MediaPlayer2'
const PLAYER = 'org.mpris.MediaPlayer2.Player'
// Track changes and play/pause come as PropertiesChanged; start and quit of any MPRIS player as NameOwnerChanged.
const MATCHES = [
  `type='signal',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path='${OBJECT}'`,
  `type='signal',member='NameOwnerChanged',arg0namespace='org.mpris.MediaPlayer2'`,
]
// Five one-cell glyphs padded to three cells each, for a wider click target.
// U+FE0E asks for the text form, so the media symbols do not turn into colour emoji.
const BUTTONS_COLUMNS = 15
const NEXT_LOOP: Record<Loop, Loop> = { None: 'Playlist', Playlist: 'Track', Track: 'None' }

export const EQ_TICK_MS = 160

type IconFrame = (step: number, playing: boolean) => string

// Height of bar i at a step, 0..1, out of phase with the other bars.
const wave = (step: number, i: number): number =>
  (Math.sin(step * (0.9 + i * 0.37) + i * 2.1) * Math.sin(step * 0.31 + i) + 1) / 2

// Braille cell: DOTS[column][row from the top] is the bit of that dot.
type Dot = [column: number, row: number]
const DOTS = [[0x01, 0x02, 0x04, 0x40], [0x08, 0x10, 0x20, 0x80]]
const cell = (dots: Dot[]): string => String.fromCodePoint(0x2800 + dots.reduce((mask, [c, r]) => mask | DOTS[c]![r]!, 0))
// The dots of a bar of height 0..4 growing from the bottom.
const bar = (column: number, height: number): Dot[] => Array.from({ length: height }, (_, r) => [column, 3 - r])
const cells = (count: number, dots: (index: number, column: number) => Dot[]): string =>
  Array.from({ length: count }, (_, i) => cell([...dots(i, 0), ...dots(i, 1)])).join('')

const bars = (barCount: number): IconFrame => (step, playing) =>
  cells(Math.ceil(barCount / 2), (i, k) => {
    const n = i * 2 + k
    return n >= barCount ? [] : bar(k, playing ? 1 + Math.round(wave(step, n) * 3) : 1)
  })

// Bars grow from the middle line in both directions: nothing, the middle line, then full height.
// A rest of REST_STEPS empties every cell once per MIRROR_CYCLE, so the loop has a blank phase.
const MIRROR_CYCLE = 24
const REST_STEPS = 1
const mirror: IconFrame = (step, playing) =>
  cells(2, (i, k) => {
    const level = !playing ? 1 : step % MIRROR_CYCLE >= MIRROR_CYCLE - REST_STEPS ? 0 : Math.round(wave(step, i * 2 + k) * 2)
    if (level === 0) return []
    return level === 1 ? [[k, 1], [k, 2]] : [[k, 0], [k, 1], [k, 2], [k, 3]]
  })

// An amplitude history sliding to the left, one new bar per step. Every SCROLL_CYCLE steps a gap
// goes through, one bar narrower than the icon so it is never entirely empty.
const SCROLL_CYCLE = 30
const amplitude = (t: number, gap: number): number =>
  t % SCROLL_CYCLE >= SCROLL_CYCLE - gap ? 0 : 1 + Math.round(wave(t * 1.7, 0) * 3)
const scroll = (cellCount: number): IconFrame => (step, playing) =>
  cells(cellCount, (i, k) => bar(k, playing ? amplitude(step + i * 2 + k, cellCount * 2 - 1) : 1))

// Pseudo-random 0..1 of an integer: a pure function, so a redraw of the same step looks the same.
const noise = (n: number): number => {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

// A one-dot wave made of half-waves of random length (2 to 4 columns), alternating crest (rows 0-1) and
// trough (rows 2-3). Extremes are drawn once and kept, so a step always redraws the same wave.
const extremes: { at: number; row: number }[] = [{ at: 0, row: 2 }]
const growExtremes = (until: number): void => {
  while (extremes[extremes.length - 1]!.at <= until) {
    const h = extremes.length
    const last = extremes[h - 1]!
    const isCrest = h % 2 === 1
    const group = isCrest ? [0, 1] : [2, 3]
    let row = group[Math.floor(noise(h * 13.7 + 5) * 2)]!
    // A crest (or trough) rarely repeats the previous one's height, and never three times in a row.
    const [prev, before] = [extremes[h - 2]?.row, extremes[h - 4]?.row]
    if (row === prev && (row === before || noise(h * 5.1 + 2) < 0.7)) row = group[1 - group.indexOf(row)]!
    // A crest on row 1 over a trough on row 2 would draw a flat line.
    if (isCrest ? row === 1 && last.row === 2 : row === 2 && last.row === 1) row = isCrest ? 0 : 3
    extremes.push({ at: last.at + 2 + Math.floor(noise(h * 7.3 + 1) * 3), row })
  }
}
const waveRow = (u: number): number => {
  growExtremes(u)
  let j = extremes.length - 2
  while (extremes[j]!.at > u) j--
  const [from, to] = [extremes[j]!, extremes[j + 1]!]
  const t = (u - from.at) / (to.at - from.at)
  return Math.round(from.row + (to.row - from.row) * ((1 - Math.cos(Math.PI * t)) / 2))
}
const line = (cellCount: number): IconFrame => (step, playing) =>
  cells(cellCount, (i, k) => [[k, playing ? waveRow(step + i * 2 + k) : 3]])

// Icon styles of the `icon` option; keep in step with its options in plugin.json.
export const ICONS: Record<string, IconFrame> = {
  braille: bars(3),
  mirror,
  scroll: scroll(2),
  wave: line(2),
  none: () => '',
}
export const DEFAULT_ICON = 'braille'
export const NO_ICON = 'none'
// Style picked in the plugin config, read by the icons pane to mark it.
export let selectedIcon = DEFAULT_ICON

type Placement = 'left' | 'center' | 'right'
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const

// Module state: a reload drops it, and the next turn starts the watcher again.
let watching = false
let queue: Promise<void> = Promise.resolve()
let lastRefresh = 0
let ticker: ReturnType<typeof setInterval> | undefined
// The `players` option: 'supported' keeps the band to the players jukebox has a service for.
let supportedOnly = false
type Listing = { hidden: boolean; target: string | null; players: { id: string; bus: string; generic: boolean }[] }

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

// An untagged local file has no title: use its file name (same rule as lib/mpris.js).
function fileTitle(url: unknown): string | undefined {
  if (typeof url !== 'string' || !url.startsWith('file:')) return undefined
  try {
    return decodeURIComponent(url.split('/').pop() ?? '').replace(/\.[^./]+$/, '') || undefined
  } catch {
    return undefined
  }
}

// The players to show, the one picked with `zik player use` and whether the band is hidden, from the CLI so that
// the browsers and the config's ignore/allow rules stay in one place (lib/generic.js).
async function listPlayers($: EngineInterface): Promise<Listing | null> {
  const { exitCode, stdout } = await $.process.run(
    ['node', `${$.plugin.root}/bin/zik`, 'player', 'list', '--json', ...(supportedOnly ? ['--supported'] : [])],
    { timeoutMs: 4000 },
  )
  return exitCode === 0 ? JSON.parse(stdout) : null
}

async function readPlayer($: EngineInterface, bus: string): Promise<NowPlaying | null> {
  const [meta, status, shuffle, loop] = await Promise.all([
    getProperty($, bus, 'Metadata'),
    getProperty($, bus, 'PlaybackStatus'),
    getProperty($, bus, 'Shuffle'),
    getProperty($, bus, 'LoopStatus'),
  ])
  const title = meta?.['xesam:title']?.data || fileTitle(meta?.['xesam:url']?.data)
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

// The player chosen with `zik player use` if it has a track, else the playing one, then the first with a track loaded.
async function readPlayers($: EngineInterface): Promise<NowPlaying | null> {
  const listing = await listPlayers($).catch(() => null)
  if (!listing || listing.hidden) return null
  const all = await Promise.all(listing.players.map(async p => ({ id: p.id, now: await readPlayer($, p.bus).catch(() => null) })))
  const chosen = all.find(p => p.id === listing.target && p.now) ?? all.find(p => p.now?.isPlaying) ?? all.find(p => p.now)
  return chosen?.now ?? null
}

// Serialised so that a burst of signals lands in order, the last read winning.
export function refresh($: EngineInterface): void {
  lastRefresh = Date.now()
  queue = queue.then(async () => {
    const next = await readPlayers($)
    await update($, now, () => next)
    syncTicker($, next?.isPlaying === true && selectedIcon !== NO_ICON)
  }).catch(() => undefined)
}

// After a player start: poll until a track is loaded, so the band previews what is about to play.
export async function refreshUntilShown($: EngineInterface, maxMs = 20000): Promise<void> {
  const end = Date.now() + maxMs
  while (Date.now() < end) {
    refresh($)
    await queue
    if ((await read($, now)) !== null) return
    await new Promise(r => setTimeout(() => r(undefined), 1000))
  }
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
  supportedOnly = options.players === 'supported'
  selectedIcon = String(options.icon) in ICONS ? String(options.icon) : DEFAULT_ICON
  const icon = ICONS[selectedIcon]!
  const width = Math.max(20, Number(options.width) || 50)
  watching = false
  if (ticker !== undefined) clearInterval(ticker)
  ticker = undefined

  // session.start is not raised again after a hot reload or when busctl dies.
  // It also picks up a `zik player use`, `zik hide` or `zik show` typed in a terminal.
  on('prompt.submit', async ($, e, next) => {
    watch($)
    refresh($)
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
    const glyph = icon(step, track.isPlaying)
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
          {glyph}{glyph && ' '}{label}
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
