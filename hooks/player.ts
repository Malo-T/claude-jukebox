import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { BandSettings, Loop, NowPlaying } from '../types'
import { ACCENTS, DEFAULT_ACCENT, DEFAULT_SIZE, SIZES } from './desktop-icons'
import type { Accent, Size } from './desktop-icons'
import { NAMES, SEPARATORS } from './separators'
import type { NameAlign, Placement, Separator } from './separators'
import { DEFAULT_ICON, ICONS } from './visualizer'
import { LIST, STATE, levelOf } from './signals'
import type { Level } from './signals'

// State and actions of the player, shared by the terminal and desktop renderings of the band.
const now = atom({ plugin: 'jukebox', key: 'now' } as const, null)

const OBJECT = '/org/mpris/MediaPlayer2'
const PLAYER = 'org.mpris.MediaPlayer2.Player'
// Track changes and play/pause come as PropertiesChanged; start and quit of any MPRIS player as NameOwnerChanged.
const MATCHES = [
  `type='signal',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path='${OBJECT}'`,
  `type='signal',member='NameOwnerChanged',arg0namespace='org.mpris.MediaPlayer2'`,
]
export const NEXT_LOOP: Record<Loop, Loop> = { None: 'Playlist', Playlist: 'Track', Track: 'None' }

export type { Placement }
export const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const satisfies Record<Placement, string>
// What a rendering needs from the plugin options.
export type BandOptions = { placement: Placement; buttonsLeft: boolean; width: number }

// What the band draws with: the plugin options, overridden by each `/zik config` pick. Shared with the settings pane's sample.
export type Resolved = BandOptions & { icon: string; players: 'all' | 'supported'; separator: Separator; name: NameAlign; equalizer: boolean; size: Size; accent: Accent }
let defaults: Resolved = { icon: DEFAULT_ICON, width: 50, placement: 'right', buttonsLeft: true, players: 'all', separator: 'open', name: 'center', equalizer: true, size: DEFAULT_SIZE, accent: DEFAULT_ACCENT }
export function resolve(picked: BandSettings = {}): Resolved {
  return {
    icon: picked.icon && picked.icon in ICONS ? picked.icon : defaults.icon,
    width: Math.max(20, picked.width ?? defaults.width),
    placement: picked.placement ?? defaults.placement,
    buttonsLeft: picked.buttons ? picked.buttons === 'left' : defaults.buttonsLeft,
    players: picked.players ?? defaults.players,
    separator: SEPARATORS.includes(picked.separator as Separator) ? (picked.separator as Separator) : defaults.separator,
    name: NAMES.includes(picked.name as NameAlign) ? (picked.name as NameAlign) : defaults.name,
    equalizer: picked.equalizer ? picked.equalizer === 'on' : defaults.equalizer,
    size: picked.size && picked.size in SIZES ? picked.size : defaults.size,
    accent: picked.accent && picked.accent in ACCENTS ? (picked.accent as Accent) : defaults.accent,
  }
}

// Style picked in the plugin config or with /zik config, drawn by the terminal band.
export let selectedIcon = DEFAULT_ICON
export function selectIcon(icon: string): void {
  selectedIcon = icon
}
export function configure(opts: { supportedOnly: boolean; defaults: Resolved }): void {
  supportedOnly = opts.supportedOnly
  defaults = opts.defaults
  selectedIcon = opts.defaults.icon
  watching = false
  listing = undefined
}

// Module state: a reload drops it, and the next turn starts the watcher again.
let watching = false
let queue: Promise<void> = Promise.resolve()
let draining = false
let pending = 0
let lastRefresh = 0
// The last players list from the CLI and the last read, undefined until the first one.
let listing: Listing | null | undefined
let last: NowPlaying | null | undefined
// `zik tray` asked for once per module: it notes the queue at each track change (one per machine, see lib/tray.js).
let trayAsked = false
// The `players` option: 'supported' keeps the band to the players jukebox has a service for.
let supportedOnly = false
type Listing = { hidden: boolean; target: string | null; band?: BandSettings; players: { id: string; bus: string; generic: boolean }[] }

// Every property of the player in one process: get-property stops at the first one a player lacks (Chromium has no Shuffle).
async function getAll($: EngineInterface, bus: string): Promise<Record<string, any> | undefined> {
  const { exitCode, stdout } = await $.process.run(
    ['busctl', '--user', '--json=short', 'call', bus, OBJECT, 'org.freedesktop.DBus.Properties', 'GetAll', 's', PLAYER],
    { timeoutMs: 2000 },
  )
  if (exitCode !== 0) return undefined
  const props = JSON.parse(stdout).data[0] as Record<string, { data: unknown }>
  return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, v.data]))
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
  const props = await getAll($, bus)
  const meta = props?.Metadata
  const title = meta?.['xesam:title']?.data || fileTitle(meta?.['xesam:url']?.data)
  if (!title) return null
  const artists: string[] = meta['xesam:artist']?.data ?? []
  const loop = props!.LoopStatus
  return {
    bus,
    title,
    artist: artists.join(', '),
    isPlaying: props!.PlaybackStatus === 'Playing',
    isShuffled: props!.Shuffle === true,
    loop: loop === 'Playlist' || loop === 'Track' ? loop : 'None',
  }
}

// The player chosen with `zik player use` if it has a track, else the playing one, then the first with a track loaded.
async function readPlayers($: EngineInterface, listing: Listing | null): Promise<NowPlaying | null> {
  if (!listing || listing.hidden) return null
  const all = await Promise.all(listing.players.map(async p => ({ id: p.id, now: await readPlayer($, p.bus).catch(() => null) })))
  const chosen = all.find(p => p.id === listing.target && p.now) ?? all.find(p => p.now?.isPlaying) ?? all.find(p => p.now)
  return chosen?.now ? { ...chosen.now, player: chosen.id, band: listing.band ?? {} } : null
}

// The scan of the state library reads an atom only in the module that declares it.
export function readNow($: EngineInterface): Promise<NowPlaying | null> {
  return read($, now)
}

// One read at a time; the signals of a burst fold into a single read after the current one, the strongest level winning.
async function drain($: EngineInterface): Promise<void> {
  draining = true
  try {
    while (pending) {
      const relist = pending === LIST || listing === undefined
      pending = 0
      try {
        // A failed list is not kept: the next signal asks again.
        if (relist) listing = (await listPlayers($).catch(() => null)) ?? undefined
        // A deezer-tui started outside zik has no tray yet; a second tray exits by itself.
        if (!trayAsked && listing?.players.some(p => p.id === 'deezer-tui')) {
          trayAsked = true
          void $.process.run(['node', `${$.plugin.root}/bin/zik`, 'tray', '--background'], { timeoutMs: 4000 }).catch(() => undefined)
        }
        const next = await readPlayers($, listing ?? null)
        last = next
        // Same track and state: no write, so no redraw (each one makes the desktop's buttons blink).
        if (JSON.stringify(await read($, now)) !== JSON.stringify(next)) await update($, now, () => next)
      } catch {
        // The band stays as last read.
      }
    }
  } finally {
    draining = false
  }
}

function schedule($: EngineInterface, level: Level): void {
  lastRefresh = Date.now()
  pending = Math.max(pending, level)
  if (!draining) queue = drain($)
}

// A full read, players list included: after a command, a setting or a prompt (`zik player use` typed in a terminal).
export function refresh($: EngineInterface): void {
  schedule($, LIST)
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

// True when it started the watcher, which reads the players first: the caller need not refresh again.
export function watch($: EngineInterface): boolean {
  if (watching) return false
  watching = true
  refresh($)
  void (async () => {
    try {
      const argv = ['busctl', '--user', 'monitor', '--json=short', ...MATCHES.flatMap(m => ['--match', m])]
      // A chunk may hold several signals or end mid-line.
      let rest = ''
      for await (const chunk of $.process.spawn({ argv })) {
        if (chunk.stream !== 'stdout') continue
        const lines = (rest + chunk.text).split('\n')
        rest = lines.pop() ?? ''
        const level = Math.max(0, ...lines.filter(l => l.trim()).map(levelOf))
        if (level) schedule($, level as Level)
      }
    } catch {
      // busctl missing or refused: the band stays as last read.
    } finally {
      watching = false
    }
  })()
  return true
}

// /clear raises no session.start and may empty the atom while the module keeps its last read: put that back
// with no process. Only a module that has read nothing yet (a reload) reads again, at most every 2 s.
const EMPTY_RETRY_MS = 2000
export function retryWhenEmpty($: EngineInterface): void {
  if (Date.now() - lastRefresh <= EMPTY_RETRY_MS) return
  lastRefresh = Date.now()
  if (watch($)) return
  if (last) void Promise.resolve(update($, now, () => last)).catch(() => undefined)
  else if (last === undefined) refresh($)
}

export function send($: EngineInterface, bus: string, method: 'Previous' | 'PlayPause' | 'Next'): Promise<unknown> {
  return $.process.run(['busctl', '--user', 'call', bus, OBJECT, PLAYER, method], { timeoutMs: 2000 }).catch(() => undefined)
}

// deezer-tui emits no PropertiesChanged for Shuffle and LoopStatus and applies writes
// asynchronously, so read back a moment after a write.
const READ_BACK_MS = 300

export async function setProperty($: EngineInterface, name: string, type: 'b' | 's', value: (t: NowPlaying) => string): Promise<void> {
  const track = await read($, now)
  if (track === null) return
  await $.process
    .run(['busctl', '--user', 'set-property', track.bus, OBJECT, PLAYER, name, type, value(track)], { timeoutMs: 2000 })
    .catch(() => undefined)
  setTimeout(() => refresh($), READ_BACK_MS)
}
