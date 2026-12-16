import type { Loop } from '../types'
import type { Control } from './transport'

// The transport's glyphs for a state: the terminal's cells, VS Code's buttons and the terminal pane's preview.
// U+FE0E asks for the text form, so the media symbols do not turn into colour emoji.
export const glyphsFor = (playing: boolean, loop: Loop): Record<Control, string> => ({
  prev: '⏮︎',
  toggle: playing ? '⏸︎' : '▶︎',
  next: '⏭︎',
  shuffle: '⤮',
  repeat: loop === 'Track' ? '⟳¹' : '⟳',
})
