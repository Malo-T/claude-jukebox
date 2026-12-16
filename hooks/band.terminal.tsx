import type { EngineInterface, RenderInput } from 'claude-code'

import type { NowPlaying } from '../types'
import { onWindows } from './backend'
import { cellWidth, fit } from './fit'
import { glyphsFor, widthsFor } from './glyphs'
import { pad } from './pad'
import { toggleConfigPane } from './panel'
import { withSeparator } from './separator'
import { insetOf, styleOf } from './separators'
import { JUSTIFY, NEXT_LOOP, send, selectedIcon, setProperty } from './player'
import type { Resolved } from './player'
import { controlsFor, transportColumns } from './transport'
import type { TransportProps } from './transport'
import type { TitleProps } from './title'
import { ICONS, NO_ICON } from './visualizer'

// Theme colour of a toggle that is on: dim means off, and the hover alone shows full strength, so it could not tell the two apart.
const ACTIVE = 'suggestion'

// The band as text cells: the terminal, and mobile, which is not supported but keeps a usable band.
export function renderTerminal(
  $: EngineInterface,
  e: RenderInput<'AbovePrompt', 'terminal' | 'mobile'>,
  track: NowPlaying,
  { placement, buttonsLeft, width, separator, name }: Resolved,
) {
  const ui = $.ui.resolve(e)
  const { Box, Button, Text } = ui
  // Only the terminal draws a Client: mobile keeps the Buttons and a still icon.
  const Client = e.surface === 'terminal' && 'Client' in ui ? ui.Client : undefined
  const columns = Math.min(width, e.props.bodyColumns)
  const windows = onWindows()
  const g = glyphsFor(track.isPlaying, track.loop, windows)
  const w = widthsFor(windows)
  const columnsOfTransport = transportColumns(windows, controlsFor(track.canShuffle !== false, track.canRepeat !== false))
  const label = track.artist ? `${track.title} — ${track.artist}` : track.title
  const iconCells = selectedIcon !== NO_ICON && Client ? cellWidth(ICONS[selectedIcon]?.(0, false) ?? '') + 1 : 0
  // The title does not shrink: cut it to what the separator, the transport, the icon and the gaps leave.
  const room = columns - insetOf(styleOf(separator, placement)) - columnsOfTransport - 1 - iconCells

  // A Client hears the click that refocuses the window, which Claude Code drops for a Button; mobile has none and keeps the Buttons.
  const buttons = Client ? (
    <Box key="buttons" flexShrink={0}>
      <Client key="transport" module="./transport.tsx" width={columnsOfTransport}
        props={{ playing: track.isPlaying, shuffled: track.isShuffled, loop: track.loop, canShuffle: track.canShuffle !== false, canRepeat: track.canRepeat !== false, windows } satisfies TransportProps} />
    </Box>
  ) : (
    <Box key="buttons" flexShrink={0}>
      <Button key="prev" label={pad(g.prev, w.prev)} plain onPress={() => send($, track.bus, 'Previous')} />
      <Button key="toggle" label={pad(g.toggle, w.toggle)} plain onPress={() => send($, track.bus, 'PlayPause')} />
      <Button key="next" label={pad(g.next, w.next)} plain onPress={() => send($, track.bus, 'Next')} />
      {track.canShuffle !== false && (
        <Button key="shuffle" label="shuffle" plain dimColor={!track.isShuffled} onPress={() => setProperty($, t => ({ name: 'Shuffle', value: !t.isShuffled }))}>
          <Text color={track.isShuffled ? ACTIVE : undefined}>{pad(g.shuffle, w.shuffle)}</Text>
        </Button>
      )}
      {track.canRepeat !== false && (
        <Button key="repeat" label="repeat" plain dimColor={track.loop === 'None'}
          onPress={() => setProperty($, t => ({ name: 'LoopStatus', value: NEXT_LOOP[t.loop] }))}>
          <Text color={track.loop === 'None' ? undefined : ACTIVE}>{pad(g.repeat, w.repeat)}</Text>
        </Button>
      )}
    </Box>
  )
  const title = (
    <Box key="title" flexGrow={1} flexShrink={1} minWidth={0} gap={1}>
      {selectedIcon !== NO_ICON && Client && <Client key="glyph" module="./glyph.tsx" props={{ icon: selectedIcon, playing: track.isPlaying }} />}
      {Client ? (
        <Client key="title" module="./title.tsx" props={{ label: fit(label, room), playing: track.isPlaying } satisfies TitleProps} />
      ) : (
        <Button key="title" label={label} plain dimColor={!track.isPlaying} onPress={() => toggleConfigPane($)}>
          <Text wrap="truncate-end">{fit(label, room)}</Text>
        </Button>
      )}
    </Box>
  )

  return (
    <Box width={e.props.bodyColumns} justifyContent={JUSTIFY[placement]}>
      {withSeparator(ui, { separator, columns, name: track.player, align: name, placement }, buttonsLeft ? [buttons, title] : [title, buttons])}
    </Box>
  )
}
