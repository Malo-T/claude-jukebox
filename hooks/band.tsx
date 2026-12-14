import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, PluginOptions } from 'claude-code'

import type { Loop, NowPlaying } from '../types'
import { look } from './look'
import { DEFAULT_ICON, ICONS, NO_ICON } from './visualizer'

const now = atom({ plugin: 'jukebox', key: 'now' } as const, null)

const OBJECT = '/org/mpris/MediaPlayer2'
const PLAYER = 'org.mpris.MediaPlayer2.Player'
// Track changes and play/pause come as PropertiesChanged; start and quit of any MPRIS player as NameOwnerChanged.
const MATCHES = [
  `type='signal',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path='${OBJECT}'`,
  `type='signal',member='NameOwnerChanged',arg0namespace='org.mpris.MediaPlayer2'`,
]
// U+FE0E asks for the text form, so the media symbols do not turn into colour emoji.
// Theme colour of a toggle that is on: dim means off, and the hover alone shows full strength, so it could not tell the two apart.
const ACTIVE = 'suggestion'
const NEXT_LOOP: Record<Loop, Loop> = { None: 'Playlist', Playlist: 'Track', Track: 'None' }

// Style picked in the plugin config, read by the icons pane to mark it.
export let selectedIcon = DEFAULT_ICON

type Placement = 'left' | 'center' | 'right'
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const

// Module state: a reload drops it, and the next turn starts the watcher again.
let watching = false
let queue: Promise<void> = Promise.resolve()
let lastRefresh = 0
// The `players` option: 'supported' keeps the band to the players jukebox has a service for.
let supportedOnly = false
type Listing = { hidden: boolean; target: string | null; players: { id: string; bus: string; generic: boolean }[] }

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
    // Same track and state: no write, so no redraw (each one makes the desktop's buttons blink).
    if (JSON.stringify(await read($, now)) !== JSON.stringify(next)) await update($, now, () => next)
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
  const width = Math.max(20, Number(options.width) || 50)
  watching = false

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
    if (track === null) {
      if (Date.now() - lastRefresh > EMPTY_RETRY_MS) {
        watch($)
        refresh($)
      }
      return next(e)
    }
    if (e.props.hasSurvey) return next(e)

    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const here = look(e.surface)
    // VS Code has no Client: the icon stays still there.
    const Client = 'Client' in ui ? ui.Client : undefined
    const columns = Math.min(width, e.props.bodyColumns)
    const label = track.artist ? `${track.title} — ${track.artist}` : track.title

    const buttons = (
      <Box key="buttons" flexShrink={0}>
        <Button key="prev" label={here.pad('⏮︎')} plain onPress={() => send($, track.bus, 'Previous')} />
        <Button key="toggle" label={here.pad(track.isPlaying ? '⏸︎' : '▶︎')} plain onPress={() => send($, track.bus, 'PlayPause')} />
        <Button key="next" label={here.pad('⏭︎')} plain onPress={() => send($, track.bus, 'Next')} />
        <Button key="shuffle" label="shuffle" plain dimColor={!track.isShuffled} onPress={() => setProperty($, 'Shuffle', 'b', t => String(!t.isShuffled))}>
          <Text color={track.isShuffled ? ACTIVE : undefined}>{here.padShuffle('⤮')}</Text>
        </Button>
        <Button key="repeat" label="repeat" plain dimColor={track.loop === 'None'}
          onPress={() => setProperty($, 'LoopStatus', 's', t => NEXT_LOOP[t.loop])}>
          <Text color={track.loop === 'None' ? undefined : ACTIVE}>{here.pad(track.loop === 'Track' ? '⟳¹' : '⟳')}</Text>
        </Button>
      </Box>
    )
    const title = (
      <Box key="title" flexGrow={1} flexShrink={1} minWidth={0} gap={1}>
        {selectedIcon !== NO_ICON && Client && <Client key="glyph" module="./glyph.tsx" props={{ icon: selectedIcon, playing: track.isPlaying }} />}
        <Text dimColor={!track.isPlaying} wrap="truncate-end">{label}</Text>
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
