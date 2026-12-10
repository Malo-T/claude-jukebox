import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, PluginOptions } from 'claude-code'

import type { NowPlaying } from '../types'

const now = atom({ plugin: 'deezer', key: 'now' } as const, null)

const BUS = 'org.mpris.MediaPlayer2.deezer'
const OBJECT = '/org/mpris/MediaPlayer2'
const PLAYER = 'org.mpris.MediaPlayer2.Player'
// Track changes and play/pause come as PropertiesChanged; start and quit as NameOwnerChanged.
const MATCHES = [
  `type='signal',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path='${OBJECT}'`,
  `type='signal',member='NameOwnerChanged',arg0='${BUS}'`,
]
// Four glyphs padded to three cells each, for a wider click target (🔀 is two cells wide).
const BUTTONS_COLUMNS = 12

type Placement = 'left' | 'center' | 'right'
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const

// Module state: a reload drops it, and the next turn starts the watcher again.
let watching = false
let queue: Promise<void> = Promise.resolve()

async function getProperty($: EngineInterface, name: string): Promise<any> {
  const { exitCode, stdout } = await $.process.run(
    ['busctl', '--user', '--json=short', 'get-property', BUS, OBJECT, PLAYER, name],
    { timeoutMs: 2000 },
  )
  return exitCode === 0 ? JSON.parse(stdout).data : undefined
}

async function readPlayer($: EngineInterface): Promise<NowPlaying | null> {
  const [meta, status, shuffle] = await Promise.all([
    getProperty($, 'Metadata'),
    getProperty($, 'PlaybackStatus'),
    getProperty($, 'Shuffle'),
  ])
  const title = meta?.['xesam:title']?.data
  if (!title) return null
  const artists: string[] = meta['xesam:artist']?.data ?? []
  return { title, artist: artists.join(', '), isPlaying: status === 'Playing', isShuffled: shuffle === true }
}

// Serialised so that a burst of signals lands in order, the last read winning.
function refresh($: EngineInterface): void {
  queue = queue.then(async () => {
    const next = await readPlayer($).catch(() => null)
    await update($, now, () => next)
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

function send($: EngineInterface, method: 'Previous' | 'PlayPause' | 'Next'): Promise<unknown> {
  return $.process.run(['busctl', '--user', 'call', BUS, OBJECT, PLAYER, method], { timeoutMs: 2000 }).catch(() => undefined)
}

function setShuffle($: EngineInterface, on: boolean): Promise<unknown> {
  return $.process
    .run(['busctl', '--user', 'set-property', BUS, OBJECT, PLAYER, 'Shuffle', 'b', String(on)], { timeoutMs: 2000 })
    .catch(() => undefined)
}

export function registerBand(on: On, options: PluginOptions): void {
  const placement = (['left', 'center', 'right'].includes(String(options.placement)) ? options.placement : 'right') as Placement
  const buttonsLeft = options.buttons !== 'right'
  const width = Math.max(20, Number(options.width) || 50)
  watching = false

  // session.start is not raised again after a hot reload or when busctl dies.
  on('prompt.submit', async ($, e, next) => {
    watch($)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const track = await read($, now)
    if (track === null || e.props.hasSurvey) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const columns = Math.min(width, e.props.bodyColumns)
    const label = track.artist ? `${track.title} — ${track.artist}` : track.title

    const buttons = (
      <Box key="buttons" flexShrink={0} width={BUTTONS_COLUMNS}>
        <Button key="prev" label=" ⏮ " plain onPress={() => send($, 'Previous')} />
        <Button key="toggle" label={track.isPlaying ? ' ⏸ ' : ' ▶ '} plain onPress={() => send($, 'PlayPause')} />
        <Button key="next" label=" ⏭ " plain onPress={() => send($, 'Next')} />
        <Button key="shuffle" label=" 🔀" plain dimColor={!track.isShuffled} onPress={async () => setShuffle($, !(await read($, now))?.isShuffled)} />
      </Box>
    )
    const title = (
      <Box key="title" flexShrink={0} width={columns - BUTTONS_COLUMNS - 1}>
        <Text dimColor={!track.isPlaying} wrap="truncate-end">
          {label}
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
