import type { EngineInterface, On } from 'claude-code'

// /dz runs the local CLI and shows its output without a model turn.
export function addDzCommand($: EngineInterface): Promise<unknown> {
  return $.command.register({
    name: 'dz',
    description: 'Deezer: status, toggle, next, prev, vol N, shuffle, playlists, search Q, play-id TYPE ID',
  })
}

export function registerDz(on: On): void {
  on('command.run', { command: 'dz' }, async ($, e) => {
    const args = e.args.trim().split(/\s+/).filter(Boolean)
    const dz = `${$.plugin.root}/../bin/dz`
    const { exitCode, stdout, stderr } = await $.process.run(['node', dz, ...(args.length ? args : ['status'])], {
      timeoutMs: 15000,
    })
    const out = (stdout + stderr).trim() || (exitCode === 0 ? 'ok' : `dz exited with ${exitCode}`)
    return { text: out, isTextDisplayOnly: true }
  })
}
