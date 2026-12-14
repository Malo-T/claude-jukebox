import type { EngineInterface, On } from 'claude-code'

import { refresh } from './band'
import { pick } from './pick'

const AGENT = 'jukebox:music'
// Asked of the agent on /zik only: the line lets the mod offer the choice as a dialog.
const CHOICES_RULE =
  '\n\nIf you ask the user to choose, end your reply with one line `CHOICES: <title> | <title> | …` listing the exact titles, and nothing after it.'
const CHOICES = /^\s*CHOICES:\s*(.+)$/m

// The agents /zik started, by id, with the request each was given: their report never wakes the main conversation.
const asked = new Map<string, string>()

// `/zik <request in plain language>`: straight to the music agent, without a turn of the session's model.
export async function askMusicAgent($: EngineInterface, request: string): Promise<string> {
  const spawned = await $.agent.spawn({ prompt: request + CHOICES_RULE, description: `zik: ${request}`.slice(0, 60), subagentType: AGENT })
  if (spawned.deny !== undefined) return `The music agent did not start: ${spawned.deny}`
  if (spawned.agentId) asked.set(spawned.agentId, request)
  return `♪ ${request}`
}

// The person picks in a dialog; a new agent gets the request again with the answer.
async function choose($: EngineInterface, request: string, question: string, choices: string[]): Promise<void> {
  let answer: string | undefined
  try {
    // Up to 4 the dialog also takes free text under "Other"; longer lists are paged.
    answer = choices.length <= 4 ? await $.ui.ask(question, choices) : await pick($, question, choices)
  } catch {
    return // dismissed
  }
  if (!answer?.trim()) return
  const followUp = `${request}\nThe user chose: ${answer.trim()}. Do it now without asking again.`
  const started = await askMusicAgent($, followUp)
  if (started.startsWith('The music agent')) $.ui.toast(started)
}

export function registerAsk(on: On): void {
  on('agent.report', async ($, e, next) => {
    const request = asked.get(e.agentId)
    if (request === undefined) return next(e)
    asked.delete(e.agentId)
    const raw = e.text.trim()
    const choices = (raw.match(CHOICES)?.[1] ?? '').split('|').map((c) => c.trim()).filter(Boolean)
    const text = raw.replace(CHOICES, '').trim() || (e.status === 'completed' ? 'Done.' : `The music agent ${e.status}.`)
    // A system row: the person reads it, the model never does.
    await $.session.append({ message: { type: 'system', name: 'jukebox.reply', content: [{ type: 'text', text }] } })
    refresh($)
    // Not awaited: the dialog waits on the person, the report has to settle now.
    if (choices.length >= 2) void choose($, request, text.split('\n').find((l) => l.trim().endsWith('?'))?.trim() || 'Which one?', choices)
    return { consumed: 'shown by /zik' }
  })

  // Without it the row shows its first line only, dim: a question listing playlists would be cut.
  on('ui.render', { plugin: 'jukebox', component: 'reply' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>♪ {e.props.text}</Text>
  })
}
