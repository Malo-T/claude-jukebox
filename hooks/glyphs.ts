import type { Loop } from '../types'
import { cells } from './pad'
import type { Control } from './transport'

// The transport's glyphs for a state: the terminal's cells, VS Code's buttons and the terminal pane's preview.
// U+FE0E asks for the text form, so the media symbols do not turn into colour emoji.
// `windows`: none of these are in the Windows console fonts (Consolas, Lucida Console); conhost borrows them unreliably and
// gives U+FE0E a cell, which leaves artefacts on hover. Glyphs both fonts have instead.
export const glyphsFor = (playing: boolean, loop: Loop, windows = false): Record<Control, string> => windows ? {
  prev: '◄◄',
  toggle: playing ? '■' : '►',
  next: '►►',
  shuffle: '≈',
  repeat: loop === 'Track' ? '∞¹' : '∞',
} : {
  prev: '⏮︎',
  toggle: playing ? '⏸︎' : '▶︎',
  next: '⏭︎',
  shuffle: '⤮',
  repeat: loop === 'Track' ? '⟳¹' : '⟳',
}

// Each button's cells: one space each side of its resting glyph, so `◄◄` gets as much room as `■`.
export const widthsFor = (windows = false): Record<Control, number> =>
  Object.fromEntries(Object.entries(glyphsFor(true, 'None', windows)).map(([c, g]) => [c, cells(g) + 2])) as Record<Control, number>
