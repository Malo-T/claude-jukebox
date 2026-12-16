# The band on Claude Desktop

How the desktop rendering of the band (0.14.0, `18c96c3`) and its settings pane (0.16.0, `a668026`) were designed,
and what the engine allows there.

## Goal and scope

Keep the player minimal, as in the terminal, and change only the drawing: on Claude Desktop use its own elements
(`Svg`, `Button` as a card, styled `Box`) instead of the workarounds written for text cells. The two renderings share
only state and actions (`hooks/player.ts`).

Left out on purpose and kept for a detail panel (see [ideas.md](../ideas.md)): cover art, progress bar, volume,
playlists, queue, context menu.

## Terminal workarounds and their desktop replacement

| Terminal (`band.terminal.tsx`, `pad.ts`, `glyph.tsx`) | Desktop (`band.graphical.tsx`, `desktop-icons.ts`) |
|------------------------------------------------------|--------------------------------------------------|
| Unicode glyphs with U+FE0E, padded with spaces to widen the click target | a `Button` card holding an `Svg`; padding sets the target, hover is native |
| shuffle and repeat "on" shown with a theme colour, since dim alone looked like hover | the SVG takes the accent colour when on, and is faded when off |
| braille icon animated by a `Client` on the surface clock | an SVG equalizer animated by SMIL in the page, with no tick from the plugin |
| width in cells, title cut by `truncate-end` | a flexible `Box`; the title takes what the buttons leave |

The switch is `e.surface`: `desktop` and `vscode` get the graphical band (VS Code since 0.20.0: its table is the desktop's
without `Client` and `Shader`, neither of which the band uses); terminal and mobile get text cells.

VS Code differs in two ways, both carried by its `ButtonStyle` (`GLYPH_BUTTONS`): it draws a `Button`'s label alone,
never an `Svg` inside it, so its buttons are the terminal's glyphs; and it wraps a row that overflows instead of
shrinking the title, so the title arrives cut by `fit` to the room the buttons leave (22 columns, measured).

## Hypotheses checked first

A throwaway prototype with hard-coded data was shown on Claude Desktop before any refactor. All three held:

1. A `Button` card containing an `Svg` works in `AbovePrompt` and passes `onPress`.
2. An SMIL-animated `Svg` keeps running across atom updates, so the buttons do not blink.
3. Theme colours work inside an `Svg` through `currentColor`.

The fallback, had the second failed, was to keep the `Client` glyph on the desktop too.

## Engine constraints found on the way

- An atom is readable only in the module that declares it (hence `readNow()` in `player.ts`).
- `$` can only be passed to a `function` declared outside the hook's file.
- A `Client` cannot draw `Svg`, `Image` or `Progress`, and cannot sit inside a `Button`.
- A desktop `Button` takes one `Text` child; several made the band vanish.
- Each atom write redraws the band and blinks the buttons under the pointer: write only on change.

## Layout limits

- Height: a `Button` adds no height; the title's text line (about 20 px) sets the bar's height. Icons of 12, 15
  and 20 px fit inside it, so a smaller icon size does not make the bar lower. Only a title drawn in SVG would, and that
  idea was dropped because the font and the truncation would have to be handled by hand.
- Position: on the desktop there is no slot below the prompt or at the top. `BesidePrompt` (a text cell right of
  the prompt, no buttons, no SVG) could hold a mini player; the corner `widget` panel does not guarantee clicks. The
  band stays above the prompt.

## Settings pane

`/zik config` opens a pane: text rows in the terminal (`panel.tsx`), native `Select` menus and a live SVG preview on
the desktop (`panel.graphical.tsx`). Desktop-only settings: `equalizer`, `size` (12, 15, 20 px) and `accent` (a few named
colours, or the text colour). Both panes write the same `ui.json` through `zik config`, so a choice applies to every
session. The engine has no slider and no colour picker; see [ideas.md](../ideas.md) for the options.

## Checking a change

Rendering is checked with `claude plugin test .` (`hooks/band.test.tsx` mounts the band on every surface). Blinking,
SMIL and the light and dark themes can only be judged by eye on Claude Desktop; see [pitfalls.md](../pitfalls.md) for
loading a working copy there.
