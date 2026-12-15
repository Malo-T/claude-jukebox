// Which bus signals are worth a refresh of the band, pure so that node tests it.

// What a refresh redoes: STATE re-reads the known players' properties (busctl, a few ms); LIST first asks the CLI
// again which players to show (a node start, some 60 ms of CPU), needed when a player comes or goes or a setting changes.
export const STATE = 1
export const LIST = 2
export type Level = typeof STATE | typeof LIST

const PLAYER = 'org.mpris.MediaPlayer2.Player'
const SHOWN = ['Metadata', 'PlaybackStatus', 'Shuffle', 'LoopStatus']

// The level a line of `busctl monitor --json=short` calls for; 0 for a signal that changes nothing the band shows.
export function levelOf(line: string): 0 | Level {
  try {
    const signal = JSON.parse(line)
    if (signal.member === 'NameOwnerChanged') return LIST
    const [iface, changed, invalidated] = signal.payload.data as [string, Record<string, unknown>, string[]]
    if (iface !== PLAYER) return 0
    // A player that ticks Position every second would otherwise cost a read per second and per session.
    return [...Object.keys(changed), ...invalidated].some(k => SHOWN.includes(k)) ? STATE : 0
  } catch {
    return LIST
  }
}
