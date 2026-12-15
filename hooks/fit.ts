// Cells a code point takes on a terminal: 0 for combining marks and variation selectors, 2 for wide (CJK, emoji), else 1.
const ZERO = /[̀-ͯ​-‏︀-️⃐-⃿]/u
const WIDE = /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦\u{1f300}-\u{1f64f}\u{1f900}-\u{1f9ff}\u{20000}-\u{3fffd}]/u
const cellsOf = (ch: string): number => (ZERO.test(ch) ? 0 : WIDE.test(ch) ? 2 : 1)

export const cellWidth = (text: string): number => [...text].reduce((n, ch) => n + cellsOf(ch), 0)

// The text cut to `max` cells, an ellipsis in the last one: a Button does not shrink, so its label must arrive short enough.
export function fit(text: string, max: number): string {
  if (cellWidth(text) <= max) return text
  if (max <= 0) return ''
  let out = ''
  let used = 0
  for (const ch of text) {
    const w = cellsOf(ch)
    if (used + w > max - 1) break
    out += ch
    used += w
  }
  return `${out.trimEnd()}…`
}
