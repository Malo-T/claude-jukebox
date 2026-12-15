// Icon frames of the playing visualizer, pure so that the band, the settings pane and the Client module share them.
export const EQ_TICK_MS = 160

type IconFrame = (step: number, playing: boolean) => string

// Height of bar i at a step, 0..1, out of phase with the other bars.
const wave = (step: number, i: number): number =>
  (Math.sin(step * (0.9 + i * 0.37) + i * 2.1) * Math.sin(step * 0.31 + i) + 1) / 2

// Braille cell: DOTS[column][row from the top] is the bit of that dot.
type Dot = [column: number, row: number]
const DOTS = [[0x01, 0x02, 0x04, 0x40], [0x08, 0x10, 0x20, 0x80]]
const cell = (dots: Dot[]): string => String.fromCodePoint(0x2800 + dots.reduce((mask, [c, r]) => mask | DOTS[c]![r]!, 0))
// The dots of a bar of height 0..4 growing from the bottom.
const bar = (column: number, height: number): Dot[] => Array.from({ length: height }, (_, r) => [column, 3 - r])
const cells = (count: number, dots: (index: number, column: number) => Dot[]): string =>
  Array.from({ length: count }, (_, i) => cell([...dots(i, 0), ...dots(i, 1)])).join('')

const bars = (barCount: number): IconFrame => (step, playing) =>
  cells(Math.ceil(barCount / 2), (i, k) => {
    const n = i * 2 + k
    return n >= barCount ? [] : bar(k, playing ? 1 + Math.round(wave(step, n) * 3) : 1)
  })

// Bars grow from the middle line in both directions: nothing, the middle line, then full height.
// A rest of REST_STEPS empties every cell once per MIRROR_CYCLE, so the loop has a blank phase.
const MIRROR_CYCLE = 24
const REST_STEPS = 1
const mirror: IconFrame = (step, playing) =>
  cells(2, (i, k) => {
    const level = !playing ? 1 : step % MIRROR_CYCLE >= MIRROR_CYCLE - REST_STEPS ? 0 : Math.round(wave(step, i * 2 + k) * 2)
    if (level === 0) return []
    return level === 1 ? [[k, 1], [k, 2]] : [[k, 0], [k, 1], [k, 2], [k, 3]]
  })

// An amplitude history sliding to the left, one new bar per step. Every SCROLL_CYCLE steps a gap
// goes through, one bar narrower than the icon so it is never entirely empty.
const SCROLL_CYCLE = 30
const amplitude = (t: number, gap: number): number =>
  t % SCROLL_CYCLE >= SCROLL_CYCLE - gap ? 0 : 1 + Math.round(wave(t * 1.7, 0) * 3)
const scroll = (cellCount: number): IconFrame => (step, playing) =>
  cells(cellCount, (i, k) => bar(k, playing ? amplitude(step + i * 2 + k, cellCount * 2 - 1) : 1))

// Pseudo-random 0..1 of an integer: a pure function, so a redraw of the same step looks the same.
const noise = (n: number): number => {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

// A one-dot wave made of half-waves of random length (2 to 4 columns), alternating crest (rows 0-1) and
// trough (rows 2-3). Extremes are drawn once and kept, so a step always redraws the same wave.
const extremes: { at: number; row: number }[] = [{ at: 0, row: 2 }]
const growExtremes = (until: number): void => {
  while (extremes[extremes.length - 1]!.at <= until) {
    const h = extremes.length
    const last = extremes[h - 1]!
    const isCrest = h % 2 === 1
    const group = isCrest ? [0, 1] : [2, 3]
    let row = group[Math.floor(noise(h * 13.7 + 5) * 2)]!
    // A crest (or trough) rarely repeats the previous one's height, and never three times in a row.
    const [prev, before] = [extremes[h - 2]?.row, extremes[h - 4]?.row]
    if (row === prev && (row === before || noise(h * 5.1 + 2) < 0.7)) row = group[1 - group.indexOf(row)]!
    // A crest on row 1 over a trough on row 2 would draw a flat line.
    if (isCrest ? row === 1 && last.row === 2 : row === 2 && last.row === 1) row = isCrest ? 0 : 3
    extremes.push({ at: last.at + 2 + Math.floor(noise(h * 7.3 + 1) * 3), row })
  }
}
const waveRow = (u: number): number => {
  growExtremes(u)
  let j = extremes.length - 2
  while (extremes[j]!.at > u) j--
  const [from, to] = [extremes[j]!, extremes[j + 1]!]
  const t = (u - from.at) / (to.at - from.at)
  return Math.round(from.row + (to.row - from.row) * ((1 - Math.cos(Math.PI * t)) / 2))
}
const line = (cellCount: number): IconFrame => (step, playing) =>
  cells(cellCount, (i, k) => [[k, playing ? waveRow(step + i * 2 + k) : 3]])

// Icon styles of the `icon` option; keep in step with its options in plugin.json.
export const ICONS: Record<string, IconFrame> = {
  braille: bars(3),
  mirror,
  scroll: scroll(2),
  wave: line(2),
  none: () => '',
}
export const DEFAULT_ICON = 'braille'
export const NO_ICON = 'none'
