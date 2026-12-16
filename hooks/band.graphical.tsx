import type { ElementTable, RenderElement, RenderSurface } from 'claude-code'

import type { NowPlaying } from '../types'
import * as icon from './desktop-icons'
import { SIZES } from './desktop-icons'
import { fit } from './fit'
import { glyphsFor } from './glyphs'
import { JUSTIFY } from './player'
import type { Resolved } from './player'
import type { Control } from './transport'

// The elements Claude Desktop and VS Code both carry, which the graphical band and pane draw with.
export type GraphicalElements = Pick<ElementTable<'desktop'>, 'Box' | 'Button' | 'Svg' | 'Text' | 'Select'>

// Claude Desktop and VS Code get the graphical band and pane: both draw Svg, neither needs a Client.
export const isGraphical = <E extends { surface: RenderSurface }>(e: E): e is Extract<E, { surface: 'desktop' | 'vscode' }> =>
  e.surface === 'desktop' || e.surface === 'vscode'

// What the buttons do: the band wires them to the player, the settings pane's preview to nothing.
export type Controls = { press: (method: 'Previous' | 'PlayPause' | 'Next') => unknown; shuffle: () => unknown; repeat: () => unknown }

// One transport button: its accessible name, its SVG and its glyph, and whether its mode is off.
type ButtonSpec = { key: Control; name: string; svg: string; glyph: string; isOff: boolean; onPress: () => unknown }

// How a surface draws the buttons. `columns`: the room they take, for a surface that does not shrink the title itself.
export type ButtonStyle = { gap: number; columns?: number; draw: (ui: GraphicalElements, edge: number, b: ButtonSpec) => RenderElement }

// Claude Desktop: a Button card holding the SVG; padding sets the target, hover is native.
const SVG_BUTTONS: ButtonStyle = {
  gap: 0,
  draw: ({ Box, Button, Svg }, edge, b) => (
    <Button key={b.key} label={b.name} plain onPress={b.onPress}>
      <Box paddingX={1}><Svg source={b.svg} alt={b.name} width={edge} height={edge} /></Box>
    </Button>
  ),
}

// VS Code draws a Button's label alone, never an Svg inside it, and wraps a row that overflows instead of shrinking the
// title. 22: the five glyph buttons with their padding, measured on a screenshot (about 130 px), 2 to spare.
const GLYPH_BUTTONS: ButtonStyle = {
  gap: 1,
  columns: 22,
  draw: ({ Button }, _edge, b) => <Button key={b.key} label={b.glyph} plain dimColor={b.isOff} onPress={b.onPress} />,
}

export const buttonStyleFor = (surface: 'desktop' | 'vscode'): ButtonStyle => (surface === 'vscode' ? GLYPH_BUTTONS : SVG_BUTTONS)

// The band for Claude Desktop and VS Code: an SVG equalizer animated by the page, with no surface clock.
// `columns` is the width of the area it sits in; the settings pane draws its preview through here with no-op controls.
export function renderGraphical(ui: GraphicalElements, columns: number, track: NowPlaying, layout: Resolved, controls: Controls, style: ButtonStyle) {
  const { Box, Svg, Text } = ui
  const { placement, buttonsLeft, width, equalizer, size, accent } = layout
  const edge = SIZES[size]
  const inner = Math.min(width, columns)
  const full = track.artist ? `${track.title} — ${track.artist}` : track.title
  // 3 for the equalizer, 1 for the gap before the title.
  const label = style.columns === undefined ? full : fit(full, inner - style.columns - (equalizer ? 3 : 0) - 1)
  const g = glyphsFor(track.isPlaying, track.loop)

  // A mode the player does not expose has no button.
  const specs: ButtonSpec[] = [
    { key: 'prev', name: 'Previous', svg: icon.previous, glyph: g.prev, isOff: false, onPress: () => controls.press('Previous') },
    { key: 'toggle', name: track.isPlaying ? 'Pause' : 'Play', svg: track.isPlaying ? icon.pause : icon.play, glyph: g.toggle, isOff: false, onPress: () => controls.press('PlayPause') },
    { key: 'next', name: 'Next', svg: icon.next, glyph: g.next, isOff: false, onPress: () => controls.press('Next') },
    ...(track.canShuffle === false ? [] : [{ key: 'shuffle' as const, name: 'Shuffle', svg: icon.shuffle(track.isShuffled, accent), glyph: g.shuffle, isOff: !track.isShuffled, onPress: controls.shuffle }]),
    ...(track.canRepeat === false ? [] : [{ key: 'repeat' as const, name: track.loop === 'Track' ? 'Repeat one' : 'Repeat', svg: icon.repeat(track.loop !== 'None', track.loop === 'Track', accent), glyph: g.repeat, isOff: track.loop === 'None', onPress: controls.repeat }]),
  ]

  // Every row sets its direction and no wrap: VS Code stacked the parts of a row that did not.
  const buttons = (
    <Box key="buttons" flexDirection="row" flexWrap="nowrap" flexShrink={0} gap={style.gap}>
      {specs.map(b => style.draw(ui, edge, b))}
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
