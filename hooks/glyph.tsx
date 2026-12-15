import type { ClientModule } from 'claude-code'

import { EQ_TICK_MS, ICONS } from './visualizer'

type Tick = { step: number; playing: boolean }

// The animation runs on the surface's own clock: redrawing the band from the plugin every tick made its buttons flicker under the pointer.
// The clock only redraws while a track plays in a focused window with motion allowed: a still frame costs nothing.
const Glyph: ClientModule<{ icon: string; playing: boolean; color?: string }, Tick> = ({ icon, playing, color }, surface) => {
  const state = surface.state
  if (state === undefined) {
    surface.every(EQ_TICK_MS, () => {
      const s = surface.state
      if (s?.playing && surface.isWindowFocused && !surface.isMotionReduced) surface.setState({ step: s.step + 1, playing: true })
    })
    surface.setState({ step: 0, playing })
  } else if (state.playing !== playing) {
    // Prompted by a change of props, so not a render loop; the clock reads it at its next tick.
    surface.setState({ step: state.step, playing })
  }
  const { Text } = surface.elements
  const frame = ICONS[icon] ?? ICONS.braille!
  return <Text color={color} dimColor={!playing}>{frame(state?.step ?? 0, playing)}</Text>
}
export default Glyph
