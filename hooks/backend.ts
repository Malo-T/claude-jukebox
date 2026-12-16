import type { EngineInterface } from 'claude-code'

import type { Loop } from '../types'
import type { Level } from './signals'
import { busctlRead, busctlSend, busctlSet, busctlWatch } from './backend.busctl'
import { smtcRead, smtcSend, smtcSet, smtcWatch } from './backend.smtc'

// The band's backend: how it reaches the players of this OS. busctl on Linux, jukebox-smtc.exe on Windows.
// Each OS brings the same four functions (read, watch, send, set); the engine only lets $ go to a named function,
// so they are picked by a switch here, not through an object of methods.
// `address` is the `bus` field of `zik player list --json` (lib/backend address()).
export type PlayerState = { title: string; artist: string; isPlaying: boolean; isShuffled: boolean; loop: Loop; canShuffle: boolean; canRepeat: boolean }
export type Command = 'Previous' | 'PlayPause' | 'Next'
export type Setting = { name: 'Shuffle'; value: boolean } | { name: 'LoopStatus'; value: Loop }
export type Kind = 'busctl' | 'smtc' | 'none'

// Before the first players list: busctl unless the OS has no bus. `none` keeps the band empty with no process.
export function kindFor(platform: string | undefined): Kind {
  return platform === 'windows' || platform === 'macos' ? 'none' : 'busctl'
}

let kind: Kind | undefined
let helper: string | undefined

// The CLI names its backend in each players list (lib/player.js players()); an older CLI names none.
export function useBackend(name: string | undefined, path: string | null | undefined): void {
  if (name === 'mpris') kind = 'busctl'
  else if (name === 'gsmtc') { kind = path ? 'smtc' : 'none'; helper = path ?? undefined }
  else if (name) kind = 'none'
}

// The band reaches its players through jukebox-smtc.exe: it runs on Windows.
export const onWindows = (): boolean => kind === 'smtc'

async function kindOf($: EngineInterface): Promise<Kind> {
  kind ??= await $.session.info().then(i => kindFor(i.platform), () => 'busctl' as const)
  return kind
}

// undefined when the player cannot be read, null when it has no track loaded.
export async function readState($: EngineInterface, address: string): Promise<PlayerState | null | undefined> {
  const k = await kindOf($)
  if (k === 'busctl') return busctlRead($, address)
  if (k === 'smtc') return smtcRead($, helper!, address)
  return undefined
}

// Calls `changed` with the refresh each change needs; resolves when the watcher stops.
export async function watchPlayers($: EngineInterface, changed: (level: Level) => void): Promise<void> {
  const k = await kindOf($)
  if (k === 'busctl') await busctlWatch($, changed)
  else if (k === 'smtc') await smtcWatch($, helper!, changed)
}

export async function sendCommand($: EngineInterface, address: string, command: Command): Promise<unknown> {
  const k = await kindOf($)
  if (k === 'busctl') return busctlSend($, address, command)
  if (k === 'smtc') return smtcSend($, helper!, address, command)
  return undefined
}

export async function writeSetting($: EngineInterface, address: string, setting: Setting): Promise<unknown> {
  const k = await kindOf($)
  if (k === 'busctl') return busctlSet($, address, setting)
  if (k === 'smtc') return smtcSet($, helper!, address, setting)
  return undefined
}
