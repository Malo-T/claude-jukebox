import type { EngineInterface } from 'claude-code'

import type { Level } from './signals'
import { levelOf } from './signals'
import type { Command, PlayerState, Setting } from './backend'

// Linux: MPRIS over the session bus, through busctl (shipped with systemd) rather than a node process per signal.
const OBJECT = '/org/mpris/MediaPlayer2'
const PLAYER = 'org.mpris.MediaPlayer2.Player'
// Track changes and play/pause come as PropertiesChanged; start and quit of any MPRIS player as NameOwnerChanged.
const MATCHES = [
  `type='signal',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path='${OBJECT}'`,
  `type='signal',member='NameOwnerChanged',arg0namespace='org.mpris.MediaPlayer2'`,
]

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

export async function busctlRead($: EngineInterface, bus: string): Promise<PlayerState | null | undefined> {
  const props = await getAll($, bus)
  if (!props) return undefined
  const meta = props.Metadata
  const title = meta?.['xesam:title']?.data || fileTitle(meta?.['xesam:url']?.data)
  if (!title) return null
  const artists: string[] = meta['xesam:artist']?.data ?? []
  const loop = props.LoopStatus
  return {
    title,
    artist: artists.join(', '),
    isPlaying: props.PlaybackStatus === 'Playing',
    isShuffled: props.Shuffle === true,
    loop: loop === 'Playlist' || loop === 'Track' ? loop : 'None',
    canShuffle: 'Shuffle' in props,
    canRepeat: 'LoopStatus' in props,
  }
}

export async function busctlWatch($: EngineInterface, changed: (level: Level) => void): Promise<void> {
  const argv = ['busctl', '--user', 'monitor', '--json=short', ...MATCHES.flatMap(m => ['--match', m])]
  // A chunk may hold several signals or end mid-line.
  let rest = ''
  for await (const chunk of $.process.spawn({ argv })) {
    if (chunk.stream !== 'stdout') continue
    const lines = (rest + chunk.text).split('\n')
    rest = lines.pop() ?? ''
    const level = Math.max(0, ...lines.filter(l => l.trim()).map(levelOf))
    if (level) changed(level as Level)
  }
}

export function busctlSend($: EngineInterface, bus: string, command: Command): Promise<unknown> {
  return $.process.run(['busctl', '--user', 'call', bus, OBJECT, PLAYER, command], { timeoutMs: 2000 })
}

export function busctlSet($: EngineInterface, bus: string, setting: Setting): Promise<unknown> {
  const [type, value] = setting.name === 'Shuffle' ? ['b', String(setting.value)] : ['s', setting.value]
  return $.process.run(['busctl', '--user', 'set-property', bus, OBJECT, PLAYER, setting.name, type, value], { timeoutMs: 2000 })
}
