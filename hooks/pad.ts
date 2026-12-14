// A glyph padded to the three cells of a terminal button (a wider click target): one space each side.
// A two-cell glyph (`⟳¹`) takes the right space, so a button never exceeds three cells.
// U+FE0E (text form of a media symbol) takes no cell.
const cells = (glyph: string): number => [...glyph.replace(/︎/g, '')].length
export const pad = (glyph: string): string => ` ${glyph}${' '.repeat(Math.max(0, 2 - cells(glyph)))}`
