import type { EngineInterface, RenderInput } from 'claude-code'

import type { NowPlaying } from '../types'
import * as icon from './desktop-icons'
import { NEXT_LOOP, send, selectedIcon, setProperty } from './player'
import type { BandOptions, Placement } from './player'
import { NO_ICON } from './visualizer'

const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const satisfies Record<Placement, string>
const SIZE = 18

// The band for Claude Desktop: SVG buttons and equalizer, drawn by the page, with no glyph padding or surface clock.
export function renderDesktop(
  $: EngineInterface,
  e: RenderInput<'AbovePrompt', 'desktop'>,
  track: NowPlaying,
  { placement, buttonsLeft, width }: BandOptions,
) {
  const { Box, Button, Svg, Text } = $.ui.resolve(e)
  const columns = Math.min(width, e.props.bodyColumns)
  const label = track.artist ? `${track.title} — ${track.artist}` : track.title

  const control = (key: string, name: string, source: string, onPress: () => unknown) => (
    <Button key={key} label={name} plain onPress={onPress}>
      <Box paddingX={1}><Svg source={source} alt={name} width={SIZE} height={SIZE} /></Box>
    </Button>
  )

  const buttons = (
    <Box key="buttons" flexShrink={0}>
      {control('prev', 'Previous', icon.previous, () => send($, track.bus, 'Previous'))}
      {control('toggle', track.isPlaying ? 'Pause' : 'Play', track.isPlaying ? icon.pause : icon.play, () => send($, track.bus, 'PlayPause'))}
      {control('next', 'Next', icon.next, () => send($, track.bus, 'Next'))}
      {control('shuffle', 'Shuffle', icon.shuffle(track.isShuffled), () => setProperty($, 'Shuffle', 'b', t => String(!t.isShuffled)))}
      {control('repeat', track.loop === 'Track' ? 'Repeat one' : 'Repeat', icon.repeat(track.loop !== 'None', track.loop === 'Track'),
        () => setProperty($, 'LoopStatus', 's', t => NEXT_LOOP[t.loop]))}
    </Box>
  )
  const title = (
    <Box key="title" flexGrow={1} flexShrink={1} minWidth={0} gap={1} alignItems="center">
      {selectedIcon !== NO_ICON && <Svg key="eq" source={icon.equalizer(track.isPlaying)} alt={track.isPlaying ? 'playing' : 'paused'} width={SIZE} height={SIZE} />}
      <Text dimColor={!track.isPlaying} wrap="truncate-end">{label}</Text>
    </Box>
  )

  return (
    <Box width={e.props.bodyColumns} justifyContent={JUSTIFY[placement]}>
      <Box width={columns} flexShrink={0} gap={1} alignItems="center">
        {buttonsLeft ? [buttons, title] : [title, buttons]}
      </Box>
    </Box>
  )
}
