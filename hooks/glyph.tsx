import type { ClientModule } from 'claude-code'

import { EQ_TICK_MS, ICONS } from './visualizer'

// The animation runs on the surface's own clock: redrawing the band from the plugin every tick made its buttons flicker under the pointer.
const Glyph: ClientModule<{ icon: string; playing: boolean }, number> = ({ icon, playing }, surface) => {
  if (surface.state === undefined) surface.every(EQ_TICK_MS, () => surface.setState((surface.state ?? 0) + 1))
  const { Text } = surface.elements
  const frame = ICONS[icon] ?? ICONS.braille!
  return <Text dimColor={!playing}>{frame(surface.state ?? 0, playing)}</Text>
}
export default Glyph
