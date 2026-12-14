// The desktop band's icons as SVG: no glyph padding, the Button's Box sets the click target.
// Neutral parts follow the text colour (currentColor); a toggle that is on takes ACCENT, one that is off is faded.
// Colours of the accent setting; `text` is the text colour itself, so a toggle that is on is told from one that is off by its opacity.
export const ACCENTS = { blue: '#4f9dff', green: '#3ecf8e', orange: '#ff9f43', pink: '#ff6fae', text: 'currentColor' } as const
export type Accent = keyof typeof ACCENTS
// Edge of the button icons, in pixels.
export const SIZES = { small: 12, medium: 15, large: 20 } as const
export type Size = keyof typeof SIZES
export const DEFAULT_ACCENT: Accent = 'blue'
export const DEFAULT_SIZE: Size = 'medium'
const NS = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"'
const solid = (body: string): string => `<svg ${NS} fill="currentColor">${body}</svg>`
const line = (body: string, on: boolean, accent: Accent): string =>
  `<svg ${NS} fill="none" stroke="${on ? ACCENTS[accent] : 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="${on ? 1 : 0.5}">${body}</svg>`

export const previous = solid('<path d="M6 5h2v14H6zM20 5v14L9 12z"/>')
export const next = solid('<path d="M16 5h2v14h-2zM4 5v14l11-7z"/>')
export const play = solid('<path d="M7 4v16l13-8z"/>')
export const pause = solid('<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>')
export const shuffle = (on: boolean, accent: Accent = DEFAULT_ACCENT): string =>
  line('<path d="M3 6h3c5 0 6 12 12 12h3M3 18h3c2 0 3.2-1.5 4.2-3.3M21 6h-3c-2 0-3.2 1.5-4.2 3.3M18 3l3 3-3 3M18 15l3 3-3 3"/>', on, accent)
// `one` puts a 1 inside the loop: repeat the track.
export const repeat = (on: boolean, one: boolean, accent: Accent = DEFAULT_ACCENT): string =>
  line(`<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>${one ? '<path d="M10.8 10.6l1.6-1.1v5.5" stroke-width="1.8"/>' : ''}`, on, accent)

// Playing: four bars animated by SMIL in the page itself, so the band is never redrawn for it. Paused: still and faded.
export const equalizer = (playing: boolean, accent: Accent = DEFAULT_ACCENT): string => {
  const bars = [0, 1, 2, 3].map(i => {
    const x = 2 + i * 5
    if (!playing) return `<rect x="${x}" y="15" width="3" height="5" rx="1.5" fill="currentColor" opacity="0.5"/>`
    const dur = (0.7 + i * 0.13).toFixed(2)
    return `<rect x="${x}" width="3" rx="1.5" fill="${ACCENTS[accent]}"><animate attributeName="height" values="4;16;7;18;4" dur="${dur}s" repeatCount="indefinite"/><animate attributeName="y" values="16;4;13;2;16" dur="${dur}s" repeatCount="indefinite"/></rect>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 22">${bars.join('')}</svg>`
}

// A round swatch of an accent, for the settings pane.
export const swatch = (accent: Accent): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="${ACCENTS[accent]}"/></svg>`
