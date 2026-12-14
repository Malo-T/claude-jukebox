import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { JUSTIFY, refresh, resolve } from './band'
import { NAMES, SEPARATORS } from './separators'
import type { NameAlign, Separator } from './separators'
import { withSeparator } from './separator'
import { look as surfaceLook } from './look'
import { EQ_TICK_MS, ICONS, NO_ICON } from './visualizer'

const PANE = 'config'
// Theme colour of the value in use, as the band's toggles.
const ACTIVE = 'suggestion'
const WIDTHS = ['30', '40', '50', '60', '80']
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
const BUTTONS = ['⏮︎', '⏸︎', '⏭︎', '⤮', '⟳'].map(surfaceLook('terminal').pad).join('')

type Current = { player: string; band: 'shown' | 'hidden'; separator?: string; name?: string; icon?: string; width?: number; placement?: string; buttons?: string; players?: string }
type Row = { label: string; key: string; current: string; def: string; values: string[]; stacked?: boolean }

// Animation step of the icons, advanced by a timer that runs while the pane is drawn (the icons pane has its own).
const tick = atom({ plugin: 'jukebox', key: 'panelTick' } as const, 0)
const CLOSED_AFTER_MS = 2000
let timer: ReturnType<typeof setInterval> | undefined
let lastDrawn = 0

function startTicker($: EngineInterface): void {
  lastDrawn = Date.now()
  if (timer !== undefined) return
  timer = setInterval(() => {
    if (Date.now() - lastDrawn > CLOSED_AFTER_MS) {
      clearInterval(timer)
      timer = undefined
      return
    }
    void Promise.resolve(update($, tick, (n) => n + 1)).catch(() => undefined)
  }, EQ_TICK_MS)
}

// What the pane draws, read by `load` in the background: a render never waits for a process, so it answers at once
// and the animation timer (which redraws every tick) shows the new data as soon as it is there.
let cache: { now: Current; ids: string[]; label: string } | undefined
let loading: Promise<void> | undefined

type Run = (a: string[]) => Promise<{ exitCode: number | null; stdout: string; stderr: string }>

function load(run: Run): Promise<void> {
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
    } catch { /* the pane keeps what it had */ } finally {
      loading = undefined
    }
  })()
  return loading
}

export async function openConfigPane($: EngineInterface): Promise<string> {
  startTicker($)
  cache = undefined // read the track playing now again
  sample = SAMPLES[Math.floor(Math.random() * SAMPLES.length)]!
  await $.ui.open({ id: PANE, title: 'jukebox settings' })
  return 'Settings pane opened: click a value to apply it. Reopen it with /zik config.'
}

export function registerConfigPane(on: On): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const zik = `${$.plugin.root}/bin/zik`
    const run: Run = (a) => $.process.run(['node', zik, ...a], { timeoutMs: 8000 })
    lastDrawn = Date.now()
    const step = await read($, tick)

    if (!cache) {
      void load(run)
      return <Text dimColor>Loading…</Text>
    }
    const { now, ids, label } = cache

    const apply = async (r: Row, name: string): Promise<void> => {
      const { key } = r
      if (key === 'player') await run(['player', 'use', name])
      else if (key === 'band') await run([name === 'hidden' ? 'hide' : 'show'])
      else await run(['config', key, name === r.def ? 'default' : name])
      refresh($)
      await loading // a read begun before the pick may predate it: read again once it ends
      await load(run)
    }

    // The band as it would be drawn: the same layout rules as band.tsx, with a moving icon, on one line.
    const base = resolve()
    const look = resolve({
      icon: now.icon, width: now.width, buttons: now.buttons as 'left' | 'right' | undefined,
      placement: now.placement as 'left' | 'center' | 'right' | undefined, players: now.players as 'all' | 'supported' | undefined,
      separator: now.separator as Separator | undefined, name: now.name as NameAlign | undefined,
    })
    const glyph = look.icon === NO_ICON ? '' : ICONS[look.icon]!(step, true)
    const title = (
      <Box key="title" flexGrow={1} flexShrink={1} minWidth={0} gap={1}>
        {glyph && <Text>{glyph}</Text>}
        <Text wrap="truncate-end">{label}</Text>
      </Box>
    )
    const buttons = <Box key="buttons" flexShrink={0}><Text>{BUTTONS}</Text></Box>
    const sample = (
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

    const value = (r: Row, name: string) => {
      const active = name === r.current
      // Visualizer values show their own moving frame; the mark and the colour tell the one in use.
      const frame = r.key === 'icon' ? `${name === NO_ICON ? '  ' : ICONS[name]!(step, true)} ` : ''
      return (
        <Button key={name} label={name} plain onPress={() => apply(r, name)}>
          <Text color={active ? ACTIVE : undefined}>{`${active ? '●' : '○'} ${frame}${name}${name === r.def ? ' (default)' : ''}  `}</Text>
        </Button>
      )
    }

    return (
      <Box flexDirection="column" paddingX={1}>
        <Box marginBottom={1} flexDirection="column">
          <Text dimColor>Preview</Text>
          {sample}
        </Box>
        {groups.map((g) => (
          <Box key={g.title} flexDirection="column" marginBottom={1}>
            <Text bold>{g.title}</Text>
            {g.rows.map((r) => (
              <Box key={r.key} flexWrap="wrap" marginBottom={1}>
                <Box width={nameWidth} flexShrink={0}><Text dimColor>{r.label}</Text></Box>
                <Box flexDirection={r.stacked ? 'column' : 'row'} flexWrap="wrap">
                  {r.values.map((name) => value(r, name))}
                </Box>
              </Box>
            ))}
          </Box>
        ))}
        <Text dimColor>● in use · (default) is the plugin option: pick it to clear your choice · changes apply at once</Text>
      </Box>
    )
  })
}
