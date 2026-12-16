import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { JUSTIFY, refresh, resolve } from './player'
import { buttonStyleFor, isGraphical } from './band.graphical'
import { renderConfigGraphical } from './panel.graphical'
import { NAMES, SEPARATORS } from './separators'
import type { NameAlign, Separator } from './separators'
import { withSeparator } from './separator'
import { onWindows } from './backend'
import { glyphsFor, widthsFor } from './glyphs'
import { pad } from './pad'
import { CONTROLS } from './transport'
import { ICONS, NO_ICON } from './visualizer'

const PANE = 'config'
// Theme colour of the value in use, as the band's toggles.
const ACTIVE = 'suggestion'
const WIDTHS = ['30', '40', '50', '60', '80']
// Every icon is two cells wide; a fixed region keeps `none` and the others in one column on the desktop too.
const ICON_CELLS = 4
// Values per line in the pane: the most that fits a narrow terminal.
const COLUMNS = 5
// Example titles for when nothing plays, long enough to show the truncation.
const SAMPLES = [
  'Last Rendezvous — Fury Weekend',
  'Sword of Truth — Magic Sword',
  'The Parachute Ending — Birdy Nam Nam',
  'Hotline Miami Theme — Benny Smiles',
  'Beyond the Event Horizon — Waveshaper',
  'Let the Beat Control Your Body — Brodinski',
  'Control Movement — Gesaffelstein'
]
// Picked each time the pane opens, so it does not change at every redraw.
let sample = SAMPLES[0]!
const buttonsRow = (windows: boolean) => CONTROLS.map(c => pad(glyphsFor(true, 'None', windows)[c], widthsFor(windows)[c])).join('')

export type Current = { player: string; band: 'shown' | 'hidden'; separator?: string; name?: string; icon?: string; width?: number; placement?: string; buttons?: string; players?: string; equalizer?: string; size?: string; accent?: string }
export type Row = { label: string; key: string; current: string; def: string; values: string[]; stacked?: boolean }

// Bumped when the settings are read again, so that the pane draws them. The icons move on the surface's own clock
// (hooks/glyph.tsx): redrawing the pane at every tick made its buttons flicker under the pointer.
const version = atom({ plugin: 'jukebox', key: 'panel' } as const, 0)

// What the pane draws, read by `load` in the background: a render never waits for a process, so it answers at once
// and `version` asks for another draw when the data is there.
let cache: { now: Current; ids: string[]; label: string } | undefined
let loading: Promise<void> | undefined

type Run = (a: string[]) => Promise<{ exitCode: number | null; stdout: string; stderr: string }>

function load($: EngineInterface, run: Run): Promise<void> {
  loading ??= (async () => {
    try {
      const got = await run(['config', '--json'])
      if (got.exitCode !== 0) return
      const listed = await run(['player', 'list', '--json'])
      // The track playing now makes the best sample: real titles are long. Nothing playing: the fixed example.
      const status = await run(['status', '--json'])
      let label = sample
      if (status.exitCode === 0) {
        try {
          const s = JSON.parse(status.stdout)
          if (s.title) label = [s.title, s.artist].filter(Boolean).join(' — ')
        } catch { /* keep the example */ }
      }
      cache = {
        label,
        now: JSON.parse(got.stdout),
        ids: listed.exitCode === 0 ? JSON.parse(listed.stdout).players.map((p: { id: string }) => p.id) : [],
      }
      await update($, version, (n) => n + 1)
    } catch { /* the pane keeps what it had */ } finally {
      loading = undefined
    }
  })()
  return loading
}

export async function openConfigPane($: EngineInterface): Promise<string> {
  cache = undefined // read the track playing now again
  sample = SAMPLES[Math.floor(Math.random() * SAMPLES.length)]!
  await $.ui.open({ id: PANE, title: 'jukebox settings', closeOnEscape: true })
  return 'Settings pane opened: click a value to apply it. Reopen it with /zik config.'
}

// The band's title: opens the settings pane, or closes it when it is already open.
export async function toggleConfigPane($: EngineInterface): Promise<void> {
  if ((await $.ui.panes()).some(pane => pane.id === PANE)) await $.ui.close({ id: PANE })
  else await openConfigPane($)
}

export function registerConfigPane(on: On): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const zik = `${$.plugin.root}/bin/zik`
    const run: Run = (a) => $.process.run(['node', zik, ...a], { timeoutMs: 8000 })
    await read($, version)

    if (!cache) {
      void load($, run)
      return <Text dimColor>Loading…</Text>
    }
    const { now, ids, label } = cache

    // One write, then one redraw: the pick is folded into the cache instead of reading every setting and the player
    // list again, which redrew the pane two or three times and restarted the preview's animation each time.
    const apply = async (r: Row, name: string): Promise<void> => {
      const { key } = r
      if (key === 'player') await run(['player', 'use', name])
      else if (key === 'band') await run([name === 'hidden' ? 'hide' : 'show'])
      else await run(['config', key, name === r.def ? 'default' : name])
      if (cache) {
        const next: Record<string, unknown> = { ...cache.now }
        if (key === 'player' || key === 'band') next[key] = name
        else if (name === r.def) delete next[key]
        else next[key] = key === 'width' ? Number(name) : name
        cache = { ...cache, now: next as Current }
      }
      refresh($)
      await update($, version, (n) => n + 1)
    }

    // The band as it would be drawn: the same layout rules as band.tsx, with a moving icon, on one line.
    const base = resolve()
    const look = resolve({
      icon: now.icon, width: now.width, buttons: now.buttons as 'left' | 'right' | undefined,
      placement: now.placement as 'left' | 'center' | 'right' | undefined, players: now.players as 'all' | 'supported' | undefined,
      separator: now.separator as Separator | undefined, name: now.name as NameAlign | undefined,
      equalizer: now.equalizer as 'on' | 'off' | undefined, size: now.size as 'small' | 'medium' | 'large' | undefined, accent: now.accent,
    })
    // Claude Desktop and VS Code have their own pane: other options, and the graphical band as the preview.
    if (isGraphical(e)) return renderConfigGraphical($.ui.resolve(e), { now, look, base, ids, label, apply, buttons: buttonStyleFor(e.surface) })
    // Only the terminal draws a Client: mobile keeps a still icon.
    const Client = e.surface === 'terminal' && 'Client' in ui ? ui.Client : undefined
    const glyph = (icon: string, key: string, color?: string) => Client
      // The props are JSON: a colour left undefined would not be.
      // No width on the Client itself: a fixed width on it wrapped the two glyphs onto two rows. The column's width sits on the Box.
      ? <Box key={key} width={ICON_CELLS} height={1} flexShrink={0}><Client key={`${key}:c`} height={1} module="./glyph.tsx" props={color ? { icon, playing: true, color } : { icon, playing: true }} /></Box>
      : <Box key={key} width={ICON_CELLS} height={1} flexShrink={0}><Text color={color}>{ICONS[icon]!(0, true)}</Text></Box>
    const title = (
      <Box key="title" flexGrow={1} flexShrink={1} minWidth={0} gap={1}>
        {look.icon !== NO_ICON && glyph(look.icon, 'glyph')}
        <Text wrap="truncate-end">{label}</Text>
      </Box>
    )
    const buttons = <Box key="buttons" flexShrink={0}><Text>{buttonsRow(onWindows())}</Text></Box>
    const previewBand = (
      // Percentages follow the pane's own width, which the viewport's columns overestimate.
      <Box width="100%" justifyContent={JUSTIFY[look.placement]}>
        {withSeparator($.ui.resolve(e), { separator: look.separator, columns: look.width, name: now.player === 'auto' ? ids[0] ?? 'deezer-tui' : now.player, align: look.name, placement: look.placement }, look.buttonsLeft ? [buttons, title] : [title, buttons])}
      </Box>
    )

    // `current` is what the band uses now; `def` the plugin's default, which a click clears from the file.
    const widths = [...new Set([...WIDTHS, String(base.width), String(look.width)])].sort((x, y) => Number(x) - Number(y))
    const groups: { title: string; rows: Row[] }[] = [
      {
        title: 'Player',
        rows: [
          { label: 'Follow', key: 'player', current: now.player, def: 'auto', values: ['auto', ...ids] },
          { label: 'Band', key: 'band', current: now.band, def: 'shown', values: ['shown', 'hidden'] },
          { label: 'Show', key: 'players', current: look.players, def: base.players, values: ['all', 'supported'] },
        ],
      },
      {
        title: 'Look',
        rows: [
          { label: 'Visualizer', key: 'icon', current: look.icon, def: base.icon, values: Object.keys(ICONS), stacked: true },
          { label: 'Width', key: 'width', current: String(look.width), def: String(base.width), values: widths },
          { label: 'Placement', key: 'placement', current: look.placement, def: base.placement, values: ['left', 'center', 'right'] },
          { label: 'Separator', key: 'separator', current: look.separator, def: base.separator, values: [...SEPARATORS] },
          { label: 'Name', key: 'name', current: look.name, def: base.name, values: [...NAMES] },
          { label: 'Buttons', key: 'buttons', current: look.buttonsLeft ? 'left' : 'right', def: base.buttonsLeft ? 'left' : 'right', values: ['left', 'right'] },
        ],
      },
    ]
    const nameWidth = Math.max(...groups.flatMap((g) => g.rows.map((r) => r.label.length))) + 2

    // A column's width is its longest value, over every row: the options line up as a grid. The width sits on a Box,
    // not in padding spaces, which the terminal and the desktop do not draw alike. A row wraps by COLUMNS so it keeps its columns.
    const colWidths = Array.from({ length: COLUMNS }, (_, j) =>
      Math.max(0, ...groups.flatMap((g) => g.rows.flatMap((r) => r.values.filter((_, i) => (r.stacked ? 0 : i % COLUMNS) === j).map((v) => v.length)))) + 4)

    const value = (r: Row, name: string, j: number) => {
      const active = name === r.current
      const color = active ? ACTIVE : undefined
      // `*` right after the name marks the plugin option's value.
      const tag = name === r.def ? '*' : ''
      // A key per row: `left` or `none` is a value of several rows, and a Button is found again by its key.
      const button = (
        <Button key={`${r.key}:${name}`} label={name} plain onPress={() => apply(r, name)}>
          <Text color={color}>{active ? `[${name}]` : ` ${name} `}{tag}</Text>
        </Button>
      )
      if (r.key !== 'icon') return <Box key={`${r.key}:${name}:cell`} width={colWidths[j]} flexShrink={0}>{button}</Box>
      // A Button holds only text, so a visualizer's moving frame sits after its button, where it keeps the grid's columns.
      return (
        <Box key={`${r.key}:${name}:row`} width={colWidths[0]! + ICON_CELLS} flexShrink={0}>
          <Box width={colWidths[0]} flexShrink={0}>{button}</Box>
          {name === NO_ICON ? <Box key="blank" width={ICON_CELLS} flexShrink={0} /> : glyph(name, `glyph-${name}`, color)}
        </Box>
      )
    }
    const lines = (r: Row) => r.stacked
      ? r.values.map((name) => [name])
      : Array.from({ length: Math.ceil(r.values.length / COLUMNS) }, (_, k) => r.values.slice(k * COLUMNS, (k + 1) * COLUMNS))

    return (
      <Box flexDirection="column" paddingX={1}>
        <Box marginBottom={1} flexDirection="column">
          <Text dimColor>Preview</Text>
          {previewBand}
        </Box>
        {groups.map((g) => (
          <Box key={g.title} flexDirection="column" marginBottom={1}>
            <Text bold>{g.title}</Text>
            {g.rows.map((r) => (
              <Box key={r.key} marginBottom={1}>
                <Box width={nameWidth} flexShrink={0}><Text dimColor>{r.label}</Text></Box>
                <Box flexDirection="column">
                  {lines(r).map((names, k) => (
                    <Box key={String(k)}>{names.map((name, j) => value(r, name, j))}</Box>
                  ))}
                </Box>
              </Box>
            ))}
          </Box>
        ))}
        <Text dimColor wrap="truncate-end">{'─'.repeat(Math.max(0, e.props.bodyColumns - 2))}</Text>
        <Text><Text color={ACTIVE}>[ ]</Text><Text dimColor> in use</Text></Text>
        <Text dimColor>* default</Text>
        <Box marginTop={1} alignSelf="flex-start" borderStyle="round" borderDimColor paddingX={1}>
          <Text dimColor>💡 tip: click the band's title to open or close this pane; Escape closes it too</Text>
        </Box>
      </Box>
    )
  })
}
