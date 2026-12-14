// Whether `/zik <args>` is a CLI command or a request in plain language for the music agent.

// Commands that take no argument: one more word makes it a sentence ("play some jazz").
const BARE = new Set(['toggle', 'play', 'pause', 'next', 'prev', 'playlists', 'hide', 'show', 'doctor', 'tray', 'icons', 'help', '--help', '-h'])
// Commands whose arguments are free-form: always the CLI's.
const FREE = new Set(['search', 'play-id', 'login', 'player', 'config'])
// What the agent cannot do: a typo of these goes to the CLI, which suggests the command. It reads "paly" or "nxt" fine.
const ADMIN = ['doctor', 'login', 'player', 'icons', 'playlists', 'config']

const distance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]!
}

export function isCommand(args: readonly string[]): boolean {
  const [cmd, ...rest] = args
  if (cmd === undefined || FREE.has(cmd)) return true
  if (BARE.has(cmd)) return rest.length === 0
  const one = rest.length === 1 ? rest[0]! : undefined
  switch (cmd) {
    case 'status': return rest.every((a) => a.startsWith('--'))
    case 'seek': return one !== undefined && /^[+-]?\d+(:\d\d?)?$/.test(one)
    case 'vol': case 'volume': return rest.length === 0 || (one !== undefined && /^\d+%?$/.test(one))
    case 'shuffle': return rest.length === 0 || one === 'on' || one === 'off'
  }
  // Short words are left to the agent: "trap" is a genre, not a typo of tray.
  return args.length === 1 && cmd.length >= 5 && ADMIN.some((w) => distance(w, cmd) <= 2)
}
