import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { selectedIcon } from './band'
import { EQ_TICK_MS, ICONS } from './visualizer'

const PANE = 'icons'
// The pane redraws every tick while open; no redraw for this long means it was closed.
const CLOSED_AFTER_MS = 2000
// Same label shape as the band: title, dash, artist.
const SAMPLE = 'Get Lucky — Daft Punk'
const BUTTONS = '⏮︎  ⏸︎  ⏭︎  ⤮  ⟳'

const preview = atom({ plugin: 'jukebox', key: 'preview' } as const, 0)

// Module state, like the band's ticker: a reload drops it.
let timer: ReturnType<typeof setInterval> | undefined
let lastDrawn = 0

// Own timer: the band's one only runs while a track plays, and the pane must move without music.
function startPreview($: EngineInterface): void {
  lastDrawn = Date.now()
  if (timer !== undefined) return
  timer = setInterval(() => {
    if (Date.now() - lastDrawn > CLOSED_AFTER_MS) {
      clearInterval(timer)
      timer = undefined
      return
    }
    void Promise.resolve(update($, preview, n => n + 1)).catch(() => undefined)
  }, EQ_TICK_MS)
}

export async function openIconsPane($: EngineInterface): Promise<string> {
  startPreview($)
  await $.ui.open({ id: PANE, title: 'Playing icons' })
  return 'Icons pane opened. It animates while it stays open; reopen it with /zik icons.'
}

export function registerIconsPane(on: On): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    lastDrawn = Date.now()
    const step = await read($, preview)
    const styles = Object.entries(ICONS)
    // The pane clips what does not fit: spend 3 rows a style when there is room, then 2, then 1.
    const room = Math.max(1, (e.viewport?.rows ?? 24) - 4)
    const perStyle = room >= styles.length * 3 + 1 ? 3 : room >= styles.length * 2 + 1 ? 2 : 1
    const nameWidth = Math.max(...styles.map(([name]) => name.length)) + ' (current)'.length

    return (
      <Box flexDirection="column">
        {styles.map(([name, frame]) => {
          const label = name + (name === selectedIcon ? ' (current)' : '')
          const glyph = frame(step, true)
          const band = <Text>{BUTTONS} {glyph}{glyph && ' '}{SAMPLE}</Text>
          return perStyle === 3 ? (
            <Box key={name} flexDirection="column" marginBottom={1}>
              <Text dimColor>{label}</Text>
              {band}
            </Box>
          ) : (
            <Box key={name} marginBottom={perStyle === 2 ? 1 : 0}>
              <Box width={nameWidth} flexShrink={0}><Text dimColor>{label}</Text></Box>
              {band}
            </Box>
          )
        })}
        {perStyle > 1 && <Text dimColor>Pick one with the "Playing icon" option of the jukebox plugin config.</Text>}
      </Box>
    )
  })
}
