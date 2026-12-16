import type { EngineInterface, RenderInput } from 'claude-code'

import type { NowPlaying } from '../types'
import { cellWidth, fit } from './fit'
import { glyphsFor } from './glyphs'
import { pad } from './pad'
import { toggleConfigPane } from './panel'
import { withSeparator } from './separator'
import { insetOf, styleOf } from './separators'
import { JUSTIFY, NEXT_LOOP, send, selectedIcon, setProperty } from './player'
import type { Resolved } from './player'
import { TRANSPORT_COLUMNS } from './transport'
import type { TransportProps } from './transport'
import type { TitleProps } from './title'
import { ICONS, NO_ICON } from './visualizer'

// The terminal's one Button, after the title: ctrl+x tab needs a Button to reach the band, and a Button cannot hold the title's Client.
const MORE = '[+]'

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
  const g = glyphsFor(track.isPlaying, track.loop)
  const label = track.artist ? `${track.title} — ${track.artist}` : track.title
  const iconCells = selectedIcon !== NO_ICON && Client ? cellWidth(ICONS[selectedIcon]?.(0, false) ?? '') + 1 : 0
  const moreCells = Client ? cellWidth(MORE) + 1 : 0
  // The title does not shrink: cut it to what the separator, the transport, the icon, the [+] and the gaps leave.
  const room = columns - insetOf(styleOf(separator, placement)) - TRANSPORT_COLUMNS - 1 - iconCells - moreCells

  // A Client hears the click that refocuses the window, which Claude Code drops for a Button; mobile has none and keeps the Buttons.
  const buttons = Client ? (
    <Box key="buttons" flexShrink={0}>
      <Client key="transport" module="./transport.tsx" width={TRANSPORT_COLUMNS}
        props={{ playing: track.isPlaying, shuffled: track.isShuffled, loop: track.loop } satisfies TransportProps} />
    </Box>
  ) : (
    <Box key="buttons" flexShrink={0}>
      <Button key="prev" label={pad(g.prev)} plain onPress={() => send($, track.bus, 'Previous')} />
      <Button key="toggle" label={pad(g.toggle)} plain onPress={() => send($, track.bus, 'PlayPause')} />
      <Button key="next" label={pad(g.next)} plain onPress={() => send($, track.bus, 'Next')} />
      <Button key="shuffle" label="shuffle" plain dimColor={!track.isShuffled} onPress={() => setProperty($, t => ({ name: 'Shuffle', value: !t.isShuffled }))}>
        <Text color={track.isShuffled ? ACTIVE : undefined}>{pad(g.shuffle)}</Text>
      </Button>
      <Button key="repeat" label="repeat" plain dimColor={track.loop === 'None'}
        onPress={() => setProperty($, t => ({ name: 'LoopStatus', value: NEXT_LOOP[t.loop] }))}>
        <Text color={track.loop === 'None' ? undefined : ACTIVE}>{pad(g.repeat)}</Text>
      </Button>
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
      {/* Opens the settings for now, the track's details later. */}
      {Client && <Button key="more" label={MORE} plain dimColor onPress={() => toggleConfigPane($)} />}
    </Box>
  )

  return (
    <Box width={e.props.bodyColumns} justifyContent={JUSTIFY[placement]}>
      {withSeparator(ui, { separator, columns, name: track.player, align: name, placement }, buttonsLeft ? [buttons, title] : [title, buttons])}
    </Box>
  )
}
