import type { EngineInterface, On } from 'claude-code'

import { openIconsPane } from './icons'

// /zik runs the local CLI and shows its output without a model turn.
export function addZikCommand($: EngineInterface): Promise<unknown> {
  return $.command.register({
    name: 'zik',
    description: 'Music player: icons (animated icon preview), status, toggle, next, prev, vol N, shuffle, playlists, search Q, play-id TYPE ID',
  })
}

export function registerZik(on: On): void {
  on('command.run', { command: 'zik' }, async ($, e) => {
    const args = e.args.trim().split(/\s+/).filter(Boolean)
    if (args[0] === 'icons') return { text: await openIconsPane($), isTextDisplayOnly: true }
    const zik = `${$.plugin.root}/../bin/zik`
    const { exitCode, stdout, stderr } = await $.process.run(['node', zik, ...(args.length ? args : ['status'])], {
      timeoutMs: 15000,
    })
    const out = (stdout + stderr).trim() || (exitCode === 0 ? 'ok' : `zik exited with ${exitCode}`)
    return { text: out, isTextDisplayOnly: true }
  })
}
