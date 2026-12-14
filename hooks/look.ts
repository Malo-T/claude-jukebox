// What differs between the surfaces that draw the band, and the padding of every button, in one place:
// band.tsx reads it and tests no surface name.
export type Look = {
  // A glyph padded to the three cells of a button (a wider click target): one space each side.
  // A two-cell glyph (`⟳¹`) takes the right space, so a button never exceeds three cells.
  pad: (glyph: string) => string
  // Shuffle's padding: the desktop spaces the icons wider, so it drops its right space there.
  padShuffle: (glyph: string) => string
}


// U+FE0E (text form of a media symbol) takes no cell.
const cells = (glyph: string): number => [...glyph.replace(/︎/g, '')].length
const pad = (glyph: string): string => ` ${glyph}${' '.repeat(Math.max(0, 2 - cells(glyph)))}`

// `surface` is `e.surface`. Any surface but the terminal counts as the desktop.
export function look(surface: string): Look {
  const desktop = surface !== 'terminal'
  return { pad, padShuffle: glyph => (desktop ? ` ${glyph}` : pad(glyph)) }
}
