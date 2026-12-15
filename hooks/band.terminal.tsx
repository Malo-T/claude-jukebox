import type { EngineInterface, RenderInput, RenderSurface } from 'claude-code'

import type { NowPlaying } from '../types'
import { cellWidth, fit } from './fit'
import { pad } from './pad'
import { toggleConfigPane } from './panel'
import { withSeparator } from './separator'
import { insetOf, styleOf } from './separators'
import { JUSTIFY, NEXT_LOOP, send, selectedIcon, setProperty } from './player'
import type { Resolved } from './player'
import { TRANSPORT_COLUMNS } from './transport'
import type { TransportProps } from './transport'
import { ICONS, NO_ICON } from './visualizer'

// Theme colour of a toggle that is on: dim means off, and the hover alone shows full strength, so it could not tell the two apart.
const ACTIVE = 'suggestion'

// The band as text cells: the terminal, and the surfaces without the desktop's drawing elements (VS Code, mobile).
export function renderTerminal(
  $: EngineInterface,
  e: RenderInput<'AbovePrompt', Exclude<RenderSurface, 'desktop'>>,
  track: NowPlaying,
  { placement, buttonsLeft, width, separator, name }: Resolved,
) {
  const ui = $.ui.resolve(e)
  const { Box, Button, Text } = ui
  // Only the terminal draws a Client: VS Code and mobile keep the Buttons and a still icon.
  const Client = e.surface === 'terminal' && 'Client' in ui ? ui.Client : undefined
  const columns = Math.min(width, e.props.bodyColumns)
  const label = track.artist ? `${track.title} — ${track.artist}` : track.title
  const iconCells = selectedIcon !== NO_ICON && Client ? cellWidth(ICONS[selectedIcon]?.(0, false) ?? '') + 1 : 0
  // The title Button does not shrink: cut its label to what the separator, the transport, the icon and the gaps leave.
  const room = columns - insetOf(styleOf(separator, placement)) - TRANSPORT_COLUMNS - 1 - iconCells

  // A Client hears the click that refocuses the window, which Claude Code drops for a Button; VS Code has none and keeps the Buttons.
  const buttons = Client ? (
    <Box key="buttons" flexShrink={0}>
      <Client key="transport" module="./transport.tsx" width={TRANSPORT_COLUMNS}
        props={{ playing: track.isPlaying, shuffled: track.isShuffled, loop: track.loop } satisfies TransportProps} />
    </Box>
  ) : (
    // U+FE0E asks for the text form, so the media symbols do not turn into colour emoji.
    <Box key="buttons" flexShrink={0}>
      <Button key="prev" label={pad('⏮︎')} plain onPress={() => send($, track.bus, 'Previous')} />
      <Button key="toggle" label={pad(track.isPlaying ? '⏸︎' : '▶︎')} plain onPress={() => send($, track.bus, 'PlayPause')} />
      <Button key="next" label={pad('⏭︎')} plain onPress={() => send($, track.bus, 'Next')} />
      <Button key="shuffle" label="shuffle" plain dimColor={!track.isShuffled} onPress={() => setProperty($, t => ({ name: 'Shuffle', value: !t.isShuffled }))}>
        <Text color={track.isShuffled ? ACTIVE : undefined}>{pad('⤮')}</Text>
      </Button>
      <Button key="repeat" label="repeat" plain dimColor={track.loop === 'None'}
        onPress={() => setProperty($, t => ({ name: 'LoopStatus', value: NEXT_LOOP[t.loop] }))}>
        <Text color={track.loop === 'None' ? undefined : ACTIVE}>{pad(track.loop === 'Track' ? '⟳¹' : '⟳')}</Text>
      </Button>
    </Box>
  )
  const title = (
    <Box key="title" flexGrow={1} flexShrink={1} minWidth={0} gap={1}>
      {selectedIcon !== NO_ICON && Client && <Client key="glyph" module="./glyph.tsx" props={{ icon: selectedIcon, playing: track.isPlaying }} />}
      {/* A Button that opens or closes the settings keeps the band a stop for ctrl+x tab: the transport Client alone is reached by a click only. */}
      <Button key="title" label={label} plain dimColor={!track.isPlaying} onPress={() => toggleConfigPane($)}>
        <Text wrap="truncate-end">{fit(label, room)}</Text>
      </Button>
    </Box>
  )

  return (
    <Box width={e.props.bodyColumns} justifyContent={JUSTIFY[placement]}>
      {withSeparator(ui, { separator, columns, name: track.player, align: name, placement }, buttonsLeft ? [buttons, title] : [title, buttons])}
    </Box>
  )
}
