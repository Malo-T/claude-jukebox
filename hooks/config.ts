import type { EngineInterface } from 'claude-code'

import { refresh } from './band'
import { pick } from './pick'
import { ICONS } from './visualizer'

type Run = (args: string[], timeoutMs?: number) => Promise<{ exitCode: number | null; stdout: string; stderr: string }>
type Current = { player: string; band: 'shown' | 'hidden'; icon?: string; width?: number; placement?: string; buttons?: string; players?: string }

const DEFAULT = 'Plugin default'
const AUTO = 'Automatic'
const DONE = 'Done'
const WIDTHS = ['30', '40', '50', '60', '80']

// A menu of the band settings, one dialog per level; each pick is saved with `zik config` and drawn at once.
export async function configMenu($: EngineInterface, run: Run): Promise<string> {
  const changes: string[] = []
  const set = async (key: string, value: string): Promise<void> => {
    const r = await run(['config', key, value])
    if (r.exitCode !== 0) throw new Error((r.stdout + r.stderr).trim() || `zik config ${key} failed`)
    changes.push(`${key} ${value}`)
    refresh($)
  }
  const choose = async (title: string, current: string | undefined, values: string[]): Promise<string | undefined> => {
    const labels = [...values.map((v) => (v === current ? `${v} (current)` : v)), ...(current !== undefined ? [DEFAULT] : [])]
    const picked = await pick($, title, labels)
    if (picked === undefined) return undefined
    return picked === DEFAULT ? 'default' : picked.replace(/ \(current\)$/, '')
  }

  for (;;) {
    const got = await run(['config', '--json'])
    if (got.exitCode !== 0) return (got.stdout + got.stderr).trim() || 'zik config failed'
    const now: Current = JSON.parse(got.stdout)
    const shown = (v: unknown): string => (v === undefined || v === null ? 'default' : String(v))
    const items: [label: string, run: () => Promise<void>][] = [
      [`Player: ${now.player}`, async () => {
        const listed = await run(['player', 'list', '--json'])
        const ids: string[] = listed.exitCode === 0 ? JSON.parse(listed.stdout).players.map((p: { id: string }) => p.id) : []
        const picked = await pick($, 'Which player does the band follow?', [AUTO, ...ids])
        if (picked) { await run(['player', 'use', picked === AUTO ? 'auto' : picked]); changes.push(`player ${picked}`); refresh($) }
      }],
      [`Band: ${now.band}`, async () => { await run([now.band === 'shown' ? 'hide' : 'show']); changes.push(`band ${now.band === 'shown' ? 'hidden' : 'shown'}`); refresh($) }],
      [`Visualizer: ${shown(now.icon)}`, async () => {
        const names = Object.keys(ICONS)
        const picked = await choose('Which playing icon? (/zik config previews them)', now.icon, names)
        if (picked) await set('icon', picked)
      }],
      [`Width: ${shown(now.width)}`, async () => {
        const picked = await choose('How wide is the player, in columns?', now.width === undefined ? undefined : String(now.width), WIDTHS)
        if (picked) await set('width', picked)
      }],
      [`Placement: ${shown(now.placement)}`, async () => {
        const picked = await choose('Where does the player sit in the band?', now.placement, ['left', 'center', 'right'])
        if (picked) await set('placement', picked)
      }],
      [`Buttons: ${shown(now.buttons)}`, async () => {
        const picked = await choose('Which side of the title for the buttons?', now.buttons, ['left', 'right'])
        if (picked) await set('buttons', picked)
      }],
      [`Players shown: ${shown(now.players)}`, async () => {
        const picked = await choose('Which players does the band show?', now.players, ['all', 'supported'])
        if (picked) await set('players', picked)
      }],
    ]
    const labels = [...items.map(([l]) => l), DONE]
    const picked = await pick($, 'jukebox settings', labels)
    const item = items.find(([l]) => l === picked)
    if (!item) break
    try { await item[1]() } catch (e) { return e instanceof Error ? e.message : String(e) }
  }
  return changes.length ? `Saved: ${changes.join(', ')}.` : 'No change.'
}
