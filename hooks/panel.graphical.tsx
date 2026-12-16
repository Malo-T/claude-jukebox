import { renderGraphical } from './band.graphical'
import type { ButtonStyle, GraphicalElements } from './band.graphical'
import * as icon from './desktop-icons'
import { ACCENTS, SIZES } from './desktop-icons'
import type { Accent } from './desktop-icons'
import type { Resolved } from './player'
import type { Row } from './panel'

const WIDTHS = ['30', '40', '50', '60', '80']
// Width of the area the preview is drawn in, in columns: wide enough to show where the placement puts the player.
const PREVIEW_COLUMNS = 80

// What the pane reads: the settings in use and the defaults, the players found, the example title, and what a click does.
export type GraphicalPane = {
  // The surface's buttons, for the preview to look like its band.
  buttons: ButtonStyle
  now: { player: string; band: 'shown' | 'hidden' }
  look: Resolved
  base: Resolved
  ids: string[]
  label: string
  apply: (row: Row, name: string) => Promise<void>
}

const noop = () => undefined

// The settings pane drawn for Claude Desktop and VS Code: the real band as the preview, and a button for each value, with a
// swatch for a colour and an icon at its size for a size. Same settings and same storage as the terminal's pane.
export function renderConfigGraphical(ui: GraphicalElements, d: GraphicalPane) {
  const { Box, Select, Svg, Text } = ui
  const { look, base, now } = d
  const widths = [...new Set([...WIDTHS, String(base.width), String(look.width)])].sort((x, y) => Number(x) - Number(y))
  const onOff = (v: boolean): string => (v ? 'on' : 'off')

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Player',
      rows: [
        { label: 'Follow', key: 'player', current: now.player, def: 'auto', values: ['auto', ...d.ids] },
        { label: 'Band', key: 'band', current: now.band, def: 'shown', values: ['shown', 'hidden'] },
        { label: 'Show', key: 'players', current: look.players, def: base.players, values: ['all', 'supported'] },
      ],
    },
    {
      title: 'Layout',
      rows: [
        { label: 'Placement', key: 'placement', current: look.placement, def: base.placement, values: ['left', 'center', 'right'] },
        { label: 'Buttons', key: 'buttons', current: look.buttonsLeft ? 'left' : 'right', def: base.buttonsLeft ? 'left' : 'right', values: ['left', 'right'] },
        { label: 'Width', key: 'width', current: String(look.width), def: String(base.width), values: widths },
      ],
    },
    {
      title: 'Look',
      rows: [
        { label: 'Equalizer', key: 'equalizer', current: onOff(look.equalizer), def: onOff(base.equalizer), values: ['on', 'off'] },
        { label: 'Icon size', key: 'size', current: look.size, def: base.size, values: Object.keys(SIZES) },
        { label: 'Accent', key: 'accent', current: look.accent, def: base.accent, values: Object.keys(ACCENTS) },
      ],
    },
  ]
  const labelWidth = Math.max(...groups.flatMap((g) => g.rows.map((r) => r.label.length))) + 2

  // The picture of the value in use, for a size or a colour, drawn after its menu.
  const picture = (r: Row) => {
    if (r.key === 'accent') return <Svg key="pic" source={icon.swatch(r.current as Accent)} alt={r.current} width={14} height={14} />
    if (r.key === 'size') {
      const edge = SIZES[r.current as keyof typeof SIZES]
      return <Svg key="pic" source={icon.play} alt={r.current} width={edge} height={edge} />
    }
    return undefined
  }
  // One native menu per setting: it draws and reads like the rest of the app, which hand-made buttons did not.
  const choice = (r: Row) => (
    <Select
      key={r.key}
      options={r.values.map((name) => ({ value: name, label: name === r.def ? `${name} (default)` : name }))}
      value={r.current}
      onSelect={(name) => d.apply(r, name)}
    />
  )

  // The sample is lit up so every state of the band shows: playing, shuffle on, repeat one.
  const sample = { bus: '', title: d.label, artist: '', isPlaying: true, isShuffled: true, loop: 'Track' as const }

  return (
    <Box flexDirection="column" paddingX={1} gap={1}>
      <Box flexDirection="column">
        <Text dimColor>Preview</Text>
        {renderGraphical(ui, PREVIEW_COLUMNS, sample, look, { press: noop, shuffle: noop, repeat: noop }, d.buttons)}
      </Box>
      {groups.map((g) => (
        <Box key={g.title} flexDirection="column" gap={1}>
          <Text bold>{g.title}</Text>
          {g.rows.map((r) => (
            <Box key={r.key} flexDirection="row" alignItems="center">
              <Box width={labelWidth} flexShrink={0}><Text dimColor>{r.label}</Text></Box>
              <Box flexDirection="row" gap={1} alignItems="center">{choice(r)}{picture(r)}</Box>
            </Box>
          ))}
        </Box>
      ))}
      <Text dimColor>(default) default option: pick it to clear your choice</Text>
      <Text dimColor>changes apply at once</Text>
    </Box>
  )
}
