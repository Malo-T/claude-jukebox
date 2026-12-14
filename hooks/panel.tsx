import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { refresh } from './band'

const PANE = 'config'
// Theme colour of the value in use, as the band's toggles.
const ACTIVE = 'suggestion'
const WIDTHS = ['30', '40', '50', '60', '80']

// Bumped after each pick so the pane reads the settings again.
const version = atom({ plugin: 'jukebox', key: 'panel' } as const, 0)

type Current = { player: string; band: 'shown' | 'hidden'; icon?: string; width?: number; placement?: string; buttons?: string; players?: string }
type Row = { label: string; key: string; current: string | undefined; values: string[]; reset?: boolean }

export async function openConfigPane($: EngineInterface): Promise<string> {
  await $.ui.open({ id: PANE, title: 'jukebox settings' })
  return 'Settings pane opened: click a value to apply it. Reopen it with /zik config.'
}

export function registerConfigPane(on: On): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const zik = `${$.plugin.root}/bin/zik`
    const run = (a: string[]) => $.process.run(['node', zik, ...a], { timeoutMs: 8000 })
    await read($, version)

    const got = await run(['config', '--json'])
    if (got.exitCode !== 0) return <Text>{(got.stdout + got.stderr).trim() || 'zik config failed'}</Text>
    const now: Current = JSON.parse(got.stdout)
    const listed = await run(['player', 'list', '--json'])
    const ids: string[] = listed.exitCode === 0 ? JSON.parse(listed.stdout).players.map((p: { id: string }) => p.id) : []

    const rows: Row[] = [
      { label: 'Player', key: 'player', current: now.player, values: ['auto', ...ids] },
      { label: 'Band', key: 'band', current: now.band, values: ['shown', 'hidden'] },
      { label: 'Visualizer', key: 'icon', current: now.icon, values: ['braille', 'mirror', 'scroll', 'wave', 'none'], reset: true },
      { label: 'Width', key: 'width', current: now.width === undefined ? undefined : String(now.width), values: WIDTHS, reset: true },
      { label: 'Placement', key: 'placement', current: now.placement, values: ['left', 'center', 'right'], reset: true },
      { label: 'Buttons', key: 'buttons', current: now.buttons, values: ['left', 'right'], reset: true },
      { label: 'Players', key: 'players', current: now.players, values: ['all', 'supported'], reset: true },
    ]
    const apply = async (key: string, value: string): Promise<void> => {
      if (key === 'player') await run(['player', 'use', value])
      else if (key === 'band') await run([value === 'hidden' ? 'hide' : 'show'])
      else await run(['config', key, value])
      refresh($)
      await update($, version, (n) => n + 1)
    }
    const nameWidth = Math.max(...rows.map((r) => r.label.length)) + 2

    return (
      <Box flexDirection="column">
        {rows.map((r) => (
          <Box key={r.key}>
            <Box width={nameWidth} flexShrink={0}><Text dimColor>{r.label}</Text></Box>
            {r.values.map((v) => (
              <Button key={v} label={v} plain onPress={() => apply(r.key, v)}>
                <Text color={v === r.current ? ACTIVE : undefined}>{` ${v} `}</Text>
              </Button>
            ))}
            {r.reset && (
              <Button key="default" label="default" plain dimColor onPress={() => apply(r.key, 'default')}>
                <Text color={r.current === undefined ? ACTIVE : undefined}>{' default '}</Text>
              </Button>
            )}
          </Box>
        ))}
        <Text dimColor>Click a value. "default" gives the choice back to the plugin options.</Text>
      </Box>
    )
  })
}
