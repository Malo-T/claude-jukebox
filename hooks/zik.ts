import type { EngineInterface, On } from 'claude-code'

import { askMusicAgent } from './ask'
import { refresh, refreshUntilShown } from './band'
import { openIconsPane } from './icons'
import { isCommand } from './route'

type Browser = { name: string; command: string; family: string; profiles: { dir: string; name: string }[] }
type Row = { id: string; installed: boolean; running: boolean; autoLogin: boolean }

// /zik runs the local CLI and shows its output without a model turn; a sentence goes to the music agent.
export function addZikCommand($: EngineInterface): Promise<unknown> {
  return $.command.register({
    name: 'zik',
    description:
      'Music player: a request in plain language (sent to the music agent), or icons (animated icon preview), status, toggle, next, prev, vol N, seek POS, shuffle, playlists, search Q, play-id TYPE ID, hide, show, player show|use|list|start|quit, login (guided)',
    argumentHint: '[command | request]',
  })
}

export function registerZik(on: On): void {
  on('command.run', { command: 'zik' }, async ($, e) => {
    const args = e.args.trim().split(/\s+/).filter(Boolean)
    if (!isCommand(args)) return { text: await askMusicAgent($, e.args.trim()), isTextDisplayOnly: true }
    if (args[0] === 'icons') return { text: await openIconsPane($), isTextDisplayOnly: true }
    const zik = `${$.plugin.root}/bin/zik`
    const run = (a: string[], timeoutMs = 15000) => $.process.run(['node', zik, ...a], { timeoutMs })

    // `/zik login` alone is guided with dialogs; with arguments it goes to the CLI as is.
    if (args.length === 1 && args[0] === 'login') return { text: await guidedLogin($, run), isTextDisplayOnly: true }

    const { exitCode, stdout, stderr } = await run(args.length ? args : ['status'])
    // These change what the band shows: redraw it now rather than at the next signal.
    if (['use', 'hide', 'show'].includes(args[0] ?? '') || (args[0] === 'player' && args[1] === 'use')) refresh($)
    // A start shows the band, then follows until a track is loaded; play only follows (it may start the default player).
    const start = args[0] === 'player' && args[1] === 'start'
    if (exitCode === 0 && (start || args[0] === 'play')) {
      void (start ? run(['show']) : Promise.resolve()).then(() => refreshUntilShown($)).catch(() => undefined)
    }
    const out = (stdout + stderr).trim() || (exitCode === 0 ? 'ok' : `zik exited with ${exitCode}`)
    return { text: out, isTextDisplayOnly: true }
  })
}

type Run = (args: string[], timeoutMs?: number) => Promise<{ exitCode: number | null; stdout: string; stderr: string }>

// The token is never typed in a dialog: it stays on the clipboard or in the browser's hand-over, and zik reads it from there.
async function guidedLogin($: EngineInterface, run: Run): Promise<string> {
  const listed = await run(['login', '--list'])
  if (listed.exitCode !== 0) return (listed.stdout + listed.stderr).trim() || 'zik login --list failed'
  const players: Row[] = JSON.parse(listed.stdout).filter((p: Row) => p.installed).sort((a: Row, b: Row) => Number(b.id === 'deezer-tui') - Number(a.id === 'deezer-tui')) // deezer-tui first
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
    const choice = await chooseBrowser($, run)
    if (!choice) return 'Cancelled.'
    const opened = await run(['login', id, '--open', ...choice])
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

// ui.ask takes 2 to 4 options: longer lists are paged, the last slot of a page being "More…".
async function pick($: EngineInterface, title: string, labels: string[]): Promise<string | undefined> {
  const more = 'More…'
  let rest = labels
  while (rest.length > 4) {
    const page = rest.slice(0, 3)
    const answer = await $.ui.ask(title, [...page, more])
    if (answer !== more) return page.includes(answer as string) ? (answer as string) : undefined
    rest = rest.slice(3)
  }
  if (rest.length === 1) return rest[0]
  const answer = await $.ui.ask(title, rest)
  return rest.includes(answer as string) ? (answer as string) : undefined
}

// Returns the flags of the login command that select the browser ([] keeps the configured one), or undefined if cancelled.
async function chooseBrowser($: EngineInterface, run: Run): Promise<string[] | undefined> {
  const listed = await run(['login', '--browsers'])
  if (listed.exitCode !== 0) return []
  const { configured, detected }: { configured: string[] | null; detected: Browser[] } = JSON.parse(listed.stdout)

  const keep = `Keep the configured one (${(configured ?? []).join(' ')})`
  const system = 'System default browser'
  const labels = [...(configured ? [keep] : []), system, ...detected.map((b) => b.name)]
  const picked = await pick($, 'Which browser opens the login page?', labels)
  if (!picked) return undefined
  if (picked === keep) return []

  let flags = ['--browser', 'default']
  if (picked !== system) {
    const browser = detected.find((b) => b.name === picked)!
    flags = ['--browser', browser.command]
    if (browser.profiles.length > 1) {
      const name = await pick($, `Which ${browser.name} profile?`, browser.profiles.map((p) => p.name))
      const profile = browser.profiles.find((p) => p.name === name)
      if (!profile) return undefined
      flags.push('--browser-arg', `--profile-directory=${profile.dir}`)
    }
  }
  const yes = 'Yes, save it'
  const save = await $.ui.ask('Use this browser for the next logins too?', [yes, 'No'])
  return save === yes ? [...flags, '--save-browser'] : flags
}
