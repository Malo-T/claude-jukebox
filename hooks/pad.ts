// A glyph padded to its terminal button (a wider click target): one space each side.
// A glyph wider than its button's resting one (`⟳¹`) takes the right space, so the band does not move.
// U+FE0E (text form of a media symbol) takes no cell.
export const cells = (glyph: string): number => [...glyph.replace(/︎/g, '')].length
export const pad = (glyph: string, width = 3): string => ` ${glyph}${' '.repeat(Math.max(0, width - 1 - cells(glyph)))}`
