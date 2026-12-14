import type { EngineInterface, On } from 'claude-code'

import { refresh } from './band'

const AGENT = 'jukebox:music'
// The agents /zik started: their report is shown as a notice and never wakes the main conversation.
const asked = new Set<string>()

// `/zik <request in plain language>`: straight to the music agent, without a turn of the session's model.
export async function askMusicAgent($: EngineInterface, request: string): Promise<string> {
  const spawned = await $.agent.spawn({ prompt: request, description: `zik: ${request}`.slice(0, 60), subagentType: AGENT })
  if (spawned.deny !== undefined) return `The music agent did not start: ${spawned.deny}`
  if (spawned.agentId) asked.add(spawned.agentId)
  return `♪ ${request}`
}

export function registerAsk(on: On): void {
  on('agent.report', async ($, e, next) => {
    if (!asked.delete(e.agentId)) return next(e)
    const text = e.text.trim() || (e.status === 'completed' ? 'Done.' : `The music agent ${e.status}.`)
    // A system row: the person reads it, the model never does.
    await $.session.append({ message: { type: 'system', name: 'jukebox.reply', content: [{ type: 'text', text }] } })
    refresh($)
    return { consumed: 'shown by /zik' }
  })

  // Without it the row shows its first line only, dim: a question listing playlists would be cut.
  on('ui.render', { plugin: 'jukebox', component: 'reply' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>♪ {e.props.text}</Text>
  })
}
