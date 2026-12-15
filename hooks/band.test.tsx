import { expect, test } from 'claude-code/testing'

const BAND = { plugin: 'jukebox', component: 'AbovePrompt', props: { bodyColumns: 80, hasSurvey: false } } as const
const TRACK = { bus: 'org.mpris.MediaPlayer2.test', title: 'Song', artist: 'Band', isPlaying: true, isShuffled: false, loop: 'Track' }

test('every surface draws the five buttons; only the desktop draws them as SVG', async ($, on) => {
  on('state.get', () => ({ value: { value: TRACK, version: 1 } }))
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    for (const key of ['prev', 'toggle', 'next', 'shuffle', 'repeat']) expect(await ui.find({ type: 'Button', key })).toBeDefined()
    expect(await ui.find({ type: 'Svg' }) !== undefined).toBe(surface === 'desktop')
    await ui.unmount()
  }
})

const PANE = {
  plugin: 'jukebox',
  component: 'Pane',
  requestId: 'config',
  props: { title: 'jukebox settings', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

test('the desktop settings pane has its own options and an SVG preview', async ($, on) => {
  // A store with a version per key, as the engine keeps: an update reads the version it writes over.
  const store = new Map<string, { value: unknown; version: number }>()
  on('state.get', (_, e: any) => ({ value: store.get(e.key) ?? { value: 0, version: 1 } }))
  on('state.set', (_, e: any) => {
    const current = store.get(e.key)?.version ?? 1
    if (e.ifVersion !== undefined && e.ifVersion !== current) return { value: { isSet: false, version: current } } as any
    store.set(e.key, { value: e.value, version: current + 1 })
    return { value: { isSet: true, version: current + 1 } } as any
  })
  const calls: string[] = []
  on('process.run', (_, e) => {
    const args = e.argv.join(' ')
    calls.push(args.replace(/^.*bin\/zik /, ''))
    const out = args.includes('config --json') ? { player: 'auto', band: 'shown' }
      : args.includes('player list') ? { players: [{ id: 'deezer-tui' }] } : { title: 'Song', artist: 'Band' }
    return { value: { exitCode: 0, stdout: JSON.stringify(out), stderr: '' } }
  })
  // The first draw only says it is loading and reads the settings in the background; the test does not redraw on a state
  // write, so it mounts again once the read has landed in the pane's cache.
  const first = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await new Promise(r => setTimeout(r, 300))
  await first.unmount()
  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const key of ['equalizer', 'size', 'accent', 'placement']) expect(await desktop.find({ type: 'Select', key })).toBeDefined()
  expect(await desktop.find({ type: 'Select', key: 'icon' })).toBeUndefined()
  expect(await desktop.find({ type: 'Button', key: 'toggle' })).toBeDefined()
  // A pick is one write: the settings are not read again, which redrew the pane several times.
  calls.length = 0
  await desktop.select({ key: 'accent', value: 'green' })
  await new Promise(r => setTimeout(r, 200))
  expect(calls.filter(c => c.startsWith('config'))).toEqual(['config accent green'])
  await desktop.unmount()
  // The terminal keeps its own pane: the visualizer, no desktop options.
  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await terminal.find({ type: 'Button', key: 'icon:braille' })).toBeDefined()
  expect(await terminal.find({ type: 'Button', key: 'accent:green' })).toBeUndefined()
  await terminal.unmount()
})

test('a long title is cut on the terminal instead of wrapping and growing the band', async ($, on) => {
  const title = 'A title long enough to take far more than the fifty columns the band gets by default'
  on('state.get', () => ({ value: { value: { ...TRACK, title }, version: 1 } }))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const shown = await ui.find({ type: 'Text', text: /…$/ })
  expect(shown).toBeDefined()
  expect([...(shown!.text ?? '')].length < 50).toBe(true)
  expect(await ui.find({ type: 'Button', key: 'title' })).toBeDefined()
  await ui.unmount()
})
