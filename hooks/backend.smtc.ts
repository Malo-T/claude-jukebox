import type { EngineInterface } from 'claude-code'

import type { Level } from './signals'
import { LIST, STATE } from './signals'
import type { Command, PlayerState, Setting } from './backend'

// Windows: the media sessions through jukebox-smtc.exe (smtc/PROTOCOL.md); `helper` is its path from `zik player list`.
const ACTIONS: Record<Command, string> = { Previous: 'prev', PlayPause: 'toggle', Next: 'next' }
const LOOPS = { None: 'none', Track: 'track', Playlist: 'playlist' } as const

export async function smtcRead($: EngineInterface, helper: string, id: string): Promise<PlayerState | null | undefined> {
  const { exitCode, stdout } = await $.process.run([helper, 'status', id], { timeoutMs: 3000 })
  if (exitCode !== 0) return undefined
  const s = JSON.parse(stdout)
  if (!s.title) return null
  return {
    title: s.title,
    artist: s.artist ?? '',
    isPlaying: s.state === 'playing',
    isShuffled: s.shuffle === true,
    loop: s.repeat === 'track' ? 'Track' : s.repeat === 'playlist' ? 'Playlist' : 'None',
    // The helper gives null for a mode the app does not expose.
    canShuffle: s.shuffle != null,
    canRepeat: s.repeat != null,
  }
}

// The helper already leaves out position updates: each line is worth a refresh.
export function smtcLevel(line: string): 0 | Level {
  try {
    const event = JSON.parse(line).event
    return event === 'players' ? LIST : event === 'state' ? STATE : 0
  } catch {
    return 0
  }
}

export async function smtcWatch($: EngineInterface, helper: string, changed: (level: Level) => void): Promise<void> {
  let rest = ''
  for await (const chunk of $.process.spawn({ argv: [helper, 'watch'] })) {
    if (chunk.stream !== 'stdout') continue
    const lines = (rest + chunk.text).split(/\r?\n/)
    rest = lines.pop() ?? ''
    const level = Math.max(0, ...lines.filter(l => l.trim()).map(smtcLevel))
    if (level) changed(level as Level)
  }
}

export function smtcSend($: EngineInterface, helper: string, id: string, command: Command): Promise<unknown> {
  return $.process.run([helper, 'control', id, ACTIONS[command]], { timeoutMs: 3000 })
}

export function smtcSet($: EngineInterface, helper: string, id: string, setting: Setting): Promise<unknown> {
  const argv = setting.name === 'Shuffle'
    ? [helper, 'shuffle', id, setting.value ? 'on' : 'off']
    : [helper, 'repeat', id, LOOPS[setting.value]]
  return $.process.run(argv, { timeoutMs: 3000 })
}
