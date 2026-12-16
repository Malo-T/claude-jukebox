import type { ClientModule } from 'claude-code'

// The terminal band's title in a Client, as hooks/transport.tsx: a Button's click is dropped when it refocuses the window.
export type TitleProps = { label: string; playing: boolean }
// What the module posts to the hooks module, read at `ui.message`.
export type TitleMessage = { press: 'title' }

type State = { hover: boolean; armed: boolean }

const Title: ClientModule<TitleProps, State> = ({ label, playing }, surface) => {
  if (surface.state === undefined) {
    surface.setState({ hover: false, armed: false })
    surface.onPointer(p => {
      const s = surface.state!
      if (p.type === 'leave') return surface.setState({ hover: false, armed: false })
      if (p.button !== undefined && p.button !== 'left') return
      // A press is a down and an up on the title, as a Button's.
      if (p.type === 'down') return surface.setState({ hover: true, armed: true })
      if (p.type === 'up') {
        if (s.armed) surface.post({ press: 'title' } satisfies TitleMessage)
        return surface.setState({ ...s, armed: false })
      }
      if (!s.hover) surface.setState({ ...s, hover: true })
    })
  }
  const hover = surface.state?.hover ?? false
  const { Text } = surface.elements
  return <Text wrap="truncate-end" dimColor={!playing && !hover} inverse={hover}>{label}</Text>
}
export default Title
