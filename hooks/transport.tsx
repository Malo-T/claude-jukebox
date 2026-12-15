import type { ClientModule } from 'claude-code'

import { pad } from './pad'

// The terminal band's buttons in a Client: Claude Code drops a Button's click when it refocuses the window, not a Client's pointer events.
export const CONTROLS = ['prev', 'toggle', 'next', 'shuffle', 'repeat'] as const
export type Control = (typeof CONTROLS)[number]
export type TransportProps = { playing: boolean; shuffled: boolean; loop: 'None' | 'Playlist' | 'Track' }
// What the module posts to the hooks module, read at `ui.message`.
export type TransportMessage = { press: Control }

// Every control takes three cells, as `pad` draws them.
const CELL = 3
export const TRANSPORT_COLUMNS = CONTROLS.length * CELL
// Theme colour of a toggle that is on, as the Button rendering had it.
const ACTIVE = 'suggestion'

type State = { hover: number; armed: number; selected: number }

const indexAt = (x: number, y: number): number => (y === 0 && x >= 0 && x < TRANSPORT_COLUMNS ? Math.floor(x / CELL) : -1)

const Transport: ClientModule<TransportProps, State> = ({ playing, shuffled, loop }, surface) => {
  if (surface.state === undefined) {
    surface.setState({ hover: -1, armed: -1, selected: -1 })
    const press = (index: number) => surface.post({ press: CONTROLS[index]! } satisfies TransportMessage)
    surface.onPointer(p => {
      const s = surface.state!
      const at = indexAt(p.x, p.y)
      if (p.type === 'leave') return surface.setState({ ...s, hover: -1 })
      if (p.button !== undefined && p.button !== 'left') return
      // A press is a down and an up on the same control, as a Button's.
      if (p.type === 'down') return surface.setState({ ...s, hover: at, armed: at, selected: -1 })
      if (p.type === 'up') {
        if (at >= 0 && at === s.armed) press(at)
        return surface.setState({ ...s, armed: -1 })
      }
      if (at !== s.hover) surface.setState({ ...s, hover: at })
    })
    surface.onKey(k => {
      const s = surface.state!
      // The first arrow lands on play/pause, as does Enter with nothing selected.
      const cur = s.selected
      if (k.key === 'left') surface.setState({ ...s, selected: cur < 0 ? 1 : Math.max(0, cur - 1) })
      else if (k.key === 'right') surface.setState({ ...s, selected: cur < 0 ? 1 : Math.min(CONTROLS.length - 1, cur + 1) })
      else if (k.key === 'return' || k.key === ' ') press(cur < 0 ? 1 : cur)
    })
  }
  const s = surface.state ?? { hover: -1, armed: -1, selected: -1 }
  const { Box, Text } = surface.elements
  // U+FE0E asks for the text form, so the media symbols do not turn into colour emoji.
  const looks: Record<Control, { glyph: string; dim?: boolean; color?: string }> = {
    prev: { glyph: pad('⏮︎') },
    toggle: { glyph: pad(playing ? '⏸︎' : '▶︎') },
    next: { glyph: pad('⏭︎') },
    shuffle: { glyph: pad('⤮'), dim: !shuffled, color: shuffled ? ACTIVE : undefined },
    repeat: { glyph: pad(loop === 'Track' ? '⟳¹' : '⟳'), dim: loop === 'None', color: loop === 'None' ? undefined : ACTIVE },
  }
  return (
    <Box>
      {CONTROLS.map((control, i) => {
        const look = looks[control]
        const lit = i === s.hover || i === s.selected
        return <Text key={control} color={look.color} dimColor={look.dim && !lit} inverse={lit}>{look.glyph}</Text>
      })}
    </Box>
  )
}
export default Transport
