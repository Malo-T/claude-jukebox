import type { EngineInterface, RenderInput, RenderSurface } from 'claude-code'

import type { NowPlaying } from '../types'
import { pad } from './pad'
import { NEXT_LOOP, send, selectedIcon, setProperty } from './player'
import type { BandOptions, Placement } from './player'
import { NO_ICON } from './visualizer'

// Theme colour of a toggle that is on: dim means off, and the hover alone shows full strength, so it could not tell the two apart.
const ACTIVE = 'suggestion'
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const satisfies Record<Placement, string>

// The band as text cells: the terminal, and the surfaces without the desktop's drawing elements (VS Code, mobile).
export function renderTerminal(
  $: EngineInterface,
  e: RenderInput<'AbovePrompt', Exclude<RenderSurface, 'desktop'>>,
  track: NowPlaying,
  { placement, buttonsLeft, width }: BandOptions,
) {
  const ui = $.ui.resolve(e)
  const { Box, Button, Text } = ui
  // VS Code has no Client: the icon stays still there.
  const Client = 'Client' in ui ? ui.Client : undefined
  const columns = Math.min(width, e.props.bodyColumns)
  const label = track.artist ? `${track.title} — ${track.artist}` : track.title

  // U+FE0E asks for the text form, so the media symbols do not turn into colour emoji.
  const buttons = (
    <Box key="buttons" flexShrink={0}>
      <Button key="prev" label={pad('⏮︎')} plain onPress={() => send($, track.bus, 'Previous')} />
      <Button key="toggle" label={pad(track.isPlaying ? '⏸︎' : '▶︎')} plain onPress={() => send($, track.bus, 'PlayPause')} />
      <Button key="next" label={pad('⏭︎')} plain onPress={() => send($, track.bus, 'Next')} />
      <Button key="shuffle" label="shuffle" plain dimColor={!track.isShuffled} onPress={() => setProperty($, 'Shuffle', 'b', t => String(!t.isShuffled))}>
        <Text color={track.isShuffled ? ACTIVE : undefined}>{pad('⤮')}</Text>
      </Button>
      <Button key="repeat" label="repeat" plain dimColor={track.loop === 'None'}
        onPress={() => setProperty($, 'LoopStatus', 's', t => NEXT_LOOP[t.loop])}>
        <Text color={track.loop === 'None' ? undefined : ACTIVE}>{pad(track.loop === 'Track' ? '⟳¹' : '⟳')}</Text>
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
}
