// What the separators are made of: the names, the characters, and the text of a rule or a frame's edge.
// The list is kept in step with lib/settings.js, plugin.json and the docs by test/separator.test.js.
export const SEPARATORS = [
  // a blank row above the player (the name, if any, goes in it)
  'space',
  // a dim rule above the player
  'line',
  // the player's row on a tinted background, under a blank row
  'tint',
  // a frame: round or square corners
  'box', 'square',
  // an open frame: its bar on the side towards the middle of the screen, or both sides when centred
  'open',
] as const
export type Separator = (typeof SEPARATORS)[number]

// Where the player name sits in the separator; `none` leaves it out.
export const NAMES = ['none', 'left', 'center', 'right'] as const
export type NameAlign = (typeof NAMES)[number]

export type Placement = 'left' | 'center' | 'right'
export type Frame = { tl: string; tr: string; bl: string; br: string; h: string; v: string; left: boolean; right: boolean; bottom: boolean }
export type Spec = { rule: string } | { frame: Frame } | { tint: true } | { space: true }

const ROUND = { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│' }
const SQUARE = { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│' }

// `placement` is where the player sits in the band: an open frame has its bar towards the middle of the screen.
export function styleOf(separator: Separator, placement: Placement): Spec {
  switch (separator) {
    case 'space': return { space: true }
    case 'line': return { rule: '─' }
    case 'tint': return { tint: true }
    case 'box': return { frame: { ...ROUND, left: true, right: true, bottom: true } }
    case 'square': return { frame: { ...SQUARE, left: true, right: true, bottom: true } }
    case 'open': return { frame: { ...ROUND, left: placement !== 'left', right: placement !== 'right', bottom: false } }
  }
}

// Cells the separator takes from the player's row, as `withSeparator` draws it: a frame side and its gap, or the tint's padding.
export function insetOf(spec: Spec): number {
  if ('frame' in spec) return (spec.frame.left ? 2 : 0) + (spec.frame.right ? 2 : 0)
  return 'tint' in spec ? 2 : 0
}

// `left` and `right` are the corners (empty for an open side). The name, when given, is written in the line as
// ` name `, at the left, middle or right, between rule characters.
export function line(left: string, h: string, right: string, columns: number, name?: string, align: NameAlign = 'center'): string {
  const room = Math.max(0, columns - left.length - right.length)
  if (!name || align === 'none' || room < 6) return left + h.repeat(room) + right
  const label = ` ${name.length > room - 3 ? `${name.slice(0, room - 4)}…` : name} `
  const free = Math.max(0, room - label.length)
  const before = align === 'left' ? Math.min(1, free) : align === 'right' ? free - Math.min(1, free) : Math.floor(free / 2)
  return left + h.repeat(before) + label + h.repeat(free - before) + right
}
