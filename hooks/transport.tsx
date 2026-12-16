import type { ClientModule } from 'claude-code'

import { glyphsFor } from './glyphs'
import { pad } from './pad'

// The terminal band's buttons in a Client: Claude Code drops a Button's click when it refocuses the window, not a Client's pointer events.
export const CONTROLS = ['prev', 'toggle', 'next', 'shuffle', 'repeat'] as const
export type Control = (typeof CONTROLS)[number]
// canShuffle, canRepeat: false drops that control from the band.
export type TransportProps = { playing: boolean; shuffled: boolean; loop: 'None' | 'Playlist' | 'Track'; canShuffle?: boolean; canRepeat?: boolean }
// What the module posts to the hooks module, read at `ui.message`.
export type TransportMessage = { press: Control }

// The controls the band draws: a mode the player does not expose has no button.
export const controlsFor = (canShuffle = true, canRepeat = true): Control[] =>
  CONTROLS.filter(c => (c !== 'shuffle' || canShuffle) && (c !== 'repeat' || canRepeat))
// Every control takes three cells, as `pad` draws them.
const CELL = 3
export const transportColumns = (controls: readonly Control[] = CONTROLS): number => controls.length * CELL
// Theme colour of a toggle that is on, as the Button rendering had it.
const ACTIVE = 'suggestion'

type State = { hover: number; armed: number }

const indexAt = (x: number, y: number, controls: readonly Control[]): number =>
  y === 0 && x >= 0 && x < transportColumns(controls) ? Math.floor(x / CELL) : -1
// The controls each surface drew last: the pointer handler outlives the props it was registered with.
const drawn = new WeakMap<object, Control[]>()

const Transport: ClientModule<TransportProps, State> = ({ playing, shuffled, loop, canShuffle = true, canRepeat = true }, surface) => {
  if (surface.state === undefined) {
    surface.setState({ hover: -1, armed: -1 })
    surface.onPointer(p => {
      const s = surface.state!
      const controls = drawn.get(surface) ?? CONTROLS
      const press = (index: number) => surface.post({ press: controls[index]! } satisfies TransportMessage)
      const at = indexAt(p.x, p.y, controls)
      if (p.type === 'leave') return surface.setState({ ...s, hover: -1 })
      if (p.button !== undefined && p.button !== 'left') return
      // A press is a down and an up on the same control, as a Button's.
      if (p.type === 'down') return surface.setState({ ...s, hover: at, armed: at })
      if (p.type === 'up') {
        if (at >= 0 && at === s.armed) press(at)
        return surface.setState({ ...s, armed: -1 })
      }
      if (at !== s.hover) surface.setState({ ...s, hover: at })
    })
    // No onKey: a Client that listens for keys takes them on a click, and the arrows then stay in the band.
  }
  const s = surface.state ?? { hover: -1, armed: -1 }
  const { Box, Text } = surface.elements
  const g = glyphsFor(playing, loop)
  const controls = controlsFor(canShuffle, canRepeat)
  drawn.set(surface, controls)
  const looks: Record<Control, { glyph: string; dim?: boolean; color?: string }> = {
    prev: { glyph: pad(g.prev) },
    toggle: { glyph: pad(g.toggle) },
    next: { glyph: pad(g.next) },
    shuffle: { glyph: pad(g.shuffle), dim: !shuffled, color: shuffled ? ACTIVE : undefined },
    repeat: { glyph: pad(g.repeat), dim: loop === 'None', color: loop === 'None' ? undefined : ACTIVE },
  }
  return (
    <Box>
      {controls.map((control, i) => {
        const look = looks[control]
        const lit = i === s.hover
        return <Text key={control} color={look.color} dimColor={look.dim && !lit} inverse={lit}>{look.glyph}</Text>
      })}
    </Box>
  )
}
export default Transport
