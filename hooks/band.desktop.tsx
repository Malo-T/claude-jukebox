import type { ElementTable, RenderSurface } from 'claude-code'

import type { NowPlaying } from '../types'
import * as icon from './desktop-icons'
import { SIZES } from './desktop-icons'
import { fit } from './fit'
import { JUSTIFY } from './player'
import type { Resolved } from './player'

// The elements the SVG band draws with, which Claude Desktop and VS Code both carry.
// Columns VS Code's five glyph buttons take with their padding, measured on a screenshot (about 130 px); 2 to spare.
const GLYPH_BUTTONS_COLUMNS = 22

export type SvgElements = Pick<ElementTable<'desktop'>, 'Box' | 'Button' | 'Svg' | 'Text' | 'Select'>

// The surfaces that get the SVG band and pane: both draw Svg, neither needs a Client.
export const isGraphical = (surface: RenderSurface) => surface === 'desktop' || surface === 'vscode'

// What the buttons do: the band wires them to the player, the settings pane's preview to nothing.
export type Controls = { press: (method: 'Previous' | 'PlayPause' | 'Next') => unknown; shuffle: () => unknown; repeat: () => unknown }

// The band for Claude Desktop and VS Code: SVG buttons and equalizer, drawn by the page, with no glyph padding or surface clock.
// `columns` is the width of the area it sits in; the settings pane draws its preview through here with no-op controls.
// `glyphs`: VS Code draws a Button's label alone, never an Svg inside it, so its buttons are one-glyph labels.
export function renderDesktop(ui: SvgElements, columns: number, track: NowPlaying, layout: Resolved, controls: Controls, glyphs = false) {
  const { Box, Button, Svg, Text } = ui
  const { placement, buttonsLeft, width, equalizer, size, accent } = layout
  const edge = SIZES[size]
  const inner = Math.min(width, columns)
  const full = track.artist ? `${track.title} — ${track.artist}` : track.title
  // VS Code wraps a row that overflows instead of shrinking the title: cut it to what the buttons and equalizer leave.
  const label = glyphs ? fit(full, inner - GLYPH_BUTTONS_COLUMNS - (equalizer ? 3 : 0) - 1) : full

  const control = (key: string, name: string, source: string, onPress: () => unknown, glyph: string, off = false) => glyphs
    ? <Button key={key} label={glyph} plain dimColor={off} onPress={onPress} />
    : (
      <Button key={key} label={name} plain onPress={onPress}>
        <Box paddingX={1}><Svg source={source} alt={name} width={edge} height={edge} /></Box>
      </Button>
    )

  const buttons = (
    <Box key="buttons" flexDirection="row" flexWrap="nowrap" flexShrink={0} gap={glyphs ? 1 : 0}>
      {control('prev', 'Previous', icon.previous, () => controls.press('Previous'), '⏮︎')}
      {control('toggle', track.isPlaying ? 'Pause' : 'Play', track.isPlaying ? icon.pause : icon.play, () => controls.press('PlayPause'), track.isPlaying ? '⏸︎' : '▶︎')}
      {control('next', 'Next', icon.next, () => controls.press('Next'), '⏭︎')}
      {control('shuffle', 'Shuffle', icon.shuffle(track.isShuffled, accent), controls.shuffle, '⤮', !track.isShuffled)}
      {control('repeat', track.loop === 'Track' ? 'Repeat one' : 'Repeat', icon.repeat(track.loop !== 'None', track.loop === 'Track', accent), controls.repeat, track.loop === 'Track' ? '⟳¹' : '⟳', track.loop === 'None')}
    </Box>
  )
  const title = (
    <Box key="title" flexDirection="row" flexWrap="nowrap" flexGrow={1} flexShrink={1} minWidth={0} gap={1} alignItems="center">
      {equalizer && <Svg key="eq" source={icon.equalizer(track.isPlaying, accent)} alt={track.isPlaying ? 'playing' : 'paused'} width={edge} height={edge} />}
      <Text dimColor={!track.isPlaying} wrap="truncate-end">{label}</Text>
    </Box>
  )

  return (
    <Box width={columns} flexDirection="row" flexWrap="nowrap" justifyContent={JUSTIFY[placement]}>
      <Box width={inner} flexDirection="row" flexWrap="nowrap" flexShrink={0} gap={1} alignItems="center">
        {buttonsLeft ? [buttons, title] : [title, buttons]}
      </Box>
    </Box>
  )
}
