import type { EngineInterface, On } from 'claude-code'

type Row = { id: string; installed: boolean; running: boolean; autoLogin: boolean }

// /zik runs the local CLI and shows its output without a model turn.
export function addZikCommand($: EngineInterface): Promise<unknown> {
  return $.command.register({
    name: 'zik',
    description:
      'Music player: status, toggle, next, prev, vol N, shuffle, playlists, search Q, play-id TYPE ID, login (guided)',
  })
}

export function registerZik(on: On): void {
  on('command.run', { command: 'zik' }, async ($, e) => {
    const args = e.args.trim().split(/\s+/).filter(Boolean)
    const zik = `${$.plugin.root}/../bin/zik`
    const run = (a: string[], timeoutMs = 15000) => $.process.run(['node', zik, ...a], { timeoutMs })

    // `/zik login` alone is guided with dialogs; with arguments it goes to the CLI as is.
    if (args.length === 1 && args[0] === 'login') return { text: await guidedLogin($, run), isTextDisplayOnly: true }

    const { exitCode, stdout, stderr } = await run(args.length ? args : ['status'])
    const out = (stdout + stderr).trim() || (exitCode === 0 ? 'ok' : `zik exited with ${exitCode}`)
    return { text: out, isTextDisplayOnly: true }
  })
}

type Run = (args: string[], timeoutMs?: number) => Promise<{ exitCode: number | null; stdout: string; stderr: string }>

// The token is never typed in a dialog: it stays on the clipboard or in the browser's hand-over, and zik reads it from there.
async function guidedLogin($: EngineInterface, run: Run): Promise<string> {
  const listed = await run(['login', '--list'])
  if (listed.exitCode !== 0) return (listed.stdout + listed.stderr).trim() || 'zik login --list failed'
  const players: Row[] = JSON.parse(listed.stdout).filter((p: Row) => p.installed)
  if (!players.length) return 'No supported player is installed (deezer-desktop, deezer-tui).'

  const id = players.length === 1 ? players[0]!.id : await $.ui.ask('Which player?', players.map((p) => p.id))
  const player = players.find((p) => p.id === id)
  if (!player) return 'Cancelled.'
  if (id === 'deezer-tui' && !player.running) {
    return 'deezer-tui is not running: start it in a terminal (deezer-tui), close its window, then run /zik login again.'
  }

  const browser = 'Log in in the browser'
  const clipboard = 'The link is already copied'
  const method = await $.ui.ask(`How do you want to log in to ${id}?`, [browser, clipboard])
  if (method !== browser && method !== clipboard) return 'Cancelled.'

  let flags = ['--clipboard']
  if (method === browser) {
    const opened = await run(['login', id, '--open'])
    const text = (opened.stdout + opened.stderr).trim()
    if (opened.exitCode !== 0) return text
    // The desktop app gets the login from the browser by itself; the others need the copied link.
    if (player.autoLogin) return text
    const done = await $.ui.ask('Copy the "Ouvrir Deezer" link on the page, then confirm.', ['Link copied', 'Cancel'])
    if (done !== 'Link copied') return 'Cancelled.'
  }

  let result = await run(['login', id, ...flags])
  let out = (result.stdout + result.stderr).trim()
  // A Family account stops on its profile picker: ask which one, then send the link again.
  const profiles = [...out.matchAll(/(\d+) \(([^)]+)\)/g)].map((m) => ({ id: m[1]!, name: m[2]! }))
  if (result.exitCode !== 0 && /several profiles/.test(out) && profiles.length >= 2 && profiles.length <= 4) {
    const name = await $.ui.ask('Which profile?', profiles.map((p) => p.name))
    const profile = profiles.find((p) => p.name === name)
    if (!profile) return 'Cancelled.'
    flags = [...flags, '--profile', profile.id]
    result = await run(['login', id, ...flags])
    out = (result.stdout + result.stderr).trim()
  }
  return out || (result.exitCode === 0 ? 'ok' : `zik exited with ${result.exitCode}`)
}
