import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { EQ_TICK_MS, ICONS, selectedIcon } from './band'

const PANE = 'icons'
const PREVIEW_MS = 60_000

const preview = atom({ plugin: 'jukebox', key: 'preview' } as const, 0)

// Module state, like the band's ticker: a reload drops it.
let timer: ReturnType<typeof setInterval> | undefined
let stopAt = 0

// Own timer: the band's one only runs while a track plays, and the pane must move without music.
function startPreview($: EngineInterface): void {
  stopAt = Date.now() + PREVIEW_MS
  if (timer !== undefined) return
  timer = setInterval(() => {
    if (Date.now() > stopAt) {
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
  return 'Icons pane opened. The animation stops after a minute; reopen it with /zik icons.'
}

export function registerIconsPane(on: On): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const step = await read($, preview)

    return (
      <Box flexDirection="column">
        {Object.entries(ICONS).map(([name, frame]) => (
          <Box key={name} gap={2}>
            <Box width={4} flexShrink={0}><Text>{frame(step, true)}</Text></Box>
            <Text dimColor={name !== selectedIcon}>{name}{name === selectedIcon ? ' (current)' : ''}</Text>
          </Box>
        ))}
        <Text dimColor>Pick one with the "Playing icon" option of the jukebox plugin config.</Text>
      </Box>
    )
  })
}
