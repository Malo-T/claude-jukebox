import type { EngineInterface } from 'claude-code'

import type { Loop } from '../types'
import type { Level } from './signals'
import { busctlRead, busctlSend, busctlSet, busctlWatch } from './backend.busctl'

// The band's backend: how it reaches the players of this OS: busctl on Linux, the GSMTC helper on Windows (to come).
// Each OS brings the same four functions (read, watch, send, set); the engine only lets $ go to a named function,
// so they are picked by a switch here, not through an object of methods.
// `address` is the `bus` field of `zik player list --json` (lib/backend address()).
export type PlayerState = { title: string; artist: string; isPlaying: boolean; isShuffled: boolean; loop: Loop }
export type Command = 'Previous' | 'PlayPause' | 'Next'
export type Setting = { name: 'Shuffle'; value: boolean } | { name: 'LoopStatus'; value: Loop }
export type Kind = 'busctl' | 'none'

// `none`: no transport for this OS yet, the band stays empty instead of failing on every signal.
export function kindFor(platform: string | undefined): Kind {
  return platform === 'windows' || platform === 'macos' ? 'none' : 'busctl'
}

let kind: Kind | undefined
async function kindOf($: EngineInterface): Promise<Kind> {
  kind ??= await $.session.info().then(i => kindFor(i.platform), () => 'busctl' as const)
  return kind
}

// undefined when the player cannot be read, null when it has no track loaded.
export async function readState($: EngineInterface, address: string): Promise<PlayerState | null | undefined> {
  return (await kindOf($)) === 'busctl' ? busctlRead($, address) : undefined
}

// Calls `changed` with the refresh each change needs; resolves when the watcher stops.
export async function watchPlayers($: EngineInterface, changed: (level: Level) => void): Promise<void> {
  if ((await kindOf($)) === 'busctl') await busctlWatch($, changed)
}

export async function sendCommand($: EngineInterface, address: string, command: Command): Promise<unknown> {
  return (await kindOf($)) === 'busctl' ? busctlSend($, address, command) : undefined
}

export async function writeSetting($: EngineInterface, address: string, setting: Setting): Promise<unknown> {
  return (await kindOf($)) === 'busctl' ? busctlSet($, address, setting) : undefined
}
