import type { EngineInterface } from 'claude-code'

// ui.ask takes 2 to 4 options: longer lists are paged, the last slot of a page being "More…".
export async function pick($: EngineInterface, title: string, labels: string[]): Promise<string | undefined> {
  const more = 'More…'
  let rest = labels
  while (rest.length > 4) {
    const page = rest.slice(0, 3)
    const answer = await $.ui.ask(title, [...page, more])
    if (answer !== more) return page.includes(answer as string) ? (answer as string) : undefined
    rest = rest.slice(3)
  }
  if (rest.length === 1) return rest[0]
  const answer = await $.ui.ask(title, rest)
  return rest.includes(answer as string) ? (answer as string) : undefined
}
