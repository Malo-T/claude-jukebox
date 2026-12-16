import { expect, test } from 'claude-code/testing'

import { transportColumns } from './transport'

const BAND = {
  plugin: 'jukebox',
  component: 'AbovePrompt',
  props: { bodyColumns: 80, hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 6, scroll: { offset: 0, bodyRows: 6 }, view: {} },
} as const
const TRACK = { bus: 'org.mpris.MediaPlayer2.test', title: 'Song', artist: 'Band', isPlaying: true, isShuffled: false, loop: 'Track' }

const CONTROLS = ['prev', 'toggle', 'next', 'shuffle', 'repeat']
// TRACK plays with the loop on one track.
const GLYPHS = ['⏮︎', '⏸︎', '⏭︎', '⤮', '⟳¹']

// The terminal draws the controls in the `transport` Client, which hears the click that refocuses the window; the others as Buttons.
test('every surface draws the five controls; Claude Desktop as SVG, VS Code as glyphs beside an SVG equalizer', async ($, on) => {
  on('state.get', () => ({ value: { value: TRACK, version: 1 } }))
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const inClient = surface === 'terminal'
    expect(await ui.find({ type: 'Client', key: 'transport' }) !== undefined).toBe(inClient)
    // A Client's module drawing comes back without its keys: the five cells are checked by their glyphs, in order.
    if (inClient) expect((await ui.findAll({ type: 'Text', in: 'transport' })).map(t => t.text?.trim())).toEqual(GLYPHS)
    else for (const key of CONTROLS) expect(await ui.find({ type: 'Button', key })).toBeDefined()
    expect(await ui.find({ type: 'Svg' }) !== undefined).toBe(surface === 'desktop' || surface === 'vscode')
    // VS Code draws a Button's label alone: its buttons are glyphs, and only the equalizer is an Svg.
    if (surface === 'vscode') expect((await ui.find({ type: 'Button', key: 'repeat' }))?.text).toBe('⟳¹')
    await ui.unmount()
  }
})

const PANE = {
  plugin: 'jukebox',
  component: 'Pane',
  requestId: 'config',
  props: { title: 'jukebox settings', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

test('the desktop and VS Code settings pane has its own options and an SVG preview', async ($, on) => {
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
    return { value: { exitCode: 0, stdout: JSON.stringify(out), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  // The first draw only says it is loading and reads the settings in the background; the test does not redraw on a state
  // write, so it mounts again once the read has landed in the pane's cache.
  const first = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await new Promise<void>(r => setTimeout(() => r(), 300))
  await first.unmount()
  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const key of ['equalizer', 'size', 'accent', 'placement']) expect(await desktop.find({ type: 'Select', key })).toBeDefined()
  expect(await desktop.find({ type: 'Select', key: 'icon' })).toBeUndefined()
  expect(await desktop.find({ type: 'Button', key: 'toggle' })).toBeDefined()
  // A pick is one write: the settings are not read again, which redrew the pane several times.
  calls.length = 0
  await desktop.select({ key: 'accent', value: 'green' })
  await new Promise<void>(r => setTimeout(() => r(), 200))
  expect(calls.filter(c => c.startsWith('config'))).toEqual(['config accent green'])
  // Only the terminal band's title opens the pane, so only the terminal pane says so.
  expect(await desktop.find({ type: 'Text', text: /band's title/ })).toBeUndefined()
  await desktop.unmount()
  const vscode = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(await vscode.find({ type: 'Select', key: 'accent' })).toBeDefined()
  expect(await vscode.find({ type: 'Svg' })).toBeDefined()
  await vscode.unmount()
  // The terminal keeps its own pane: the visualizer, no desktop options.
  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await terminal.find({ type: 'Button', key: 'icon:braille' })).toBeDefined()
  expect(await terminal.find({ type: 'Button', key: 'accent:green' })).toBeUndefined()
  expect(await terminal.find({ type: 'Text', text: /band's title/ })).toBeDefined()
  await terminal.unmount()
})

test('a long title is cut on the terminal instead of wrapping and growing the band', async ($, on) => {
  const title = 'A title long enough to take far more than the fifty columns the band gets by default'
  on('state.get', () => ({ value: { value: { ...TRACK, title }, version: 1 } }))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const shown = await ui.find({ type: 'Text', text: /…$/, in: 'title' })
  expect(shown).toBeDefined()
  expect([...(shown!.text ?? '')].length < 50).toBe(true)
  // The title is a Client, which hears the click that refocuses the window, and the terminal band holds no Button.
  expect(await ui.find({ type: 'Client', key: 'title' })).toBeDefined()
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('a long title is cut on VS Code, which wraps an overflowing row instead of shrinking it', async ($, on) => {
  const title = 'A title long enough to take far more than the fifty columns the band gets by default'
  on('state.get', () => ({ value: { value: { ...TRACK, title }, version: 1 } }))
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const shown = await ui.find({ type: 'Text', text: /…$/ })
  expect(shown).toBeDefined()
  expect([...(shown!.text ?? '')].length <= 50 - 22 - 3 - 1).toBe(true)
  await ui.unmount()
})

test('a player without shuffle or repeat draws neither button on any surface', async ($, on) => {
  on('state.get', () => ({ value: { value: { ...TRACK, canShuffle: false, canRepeat: false }, version: 1 } }))
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    if (surface === 'terminal') {
      expect((await ui.findAll({ type: 'Text', in: 'transport' })).map(t => t.text)).toEqual([' ⏮︎ ', ' ⏸︎ ', ' ⏭︎ '])
      expect((await ui.find({ type: 'Client', key: 'transport' }))?.props?.width).toBe(9)
    }
    for (const key of ['prev', 'toggle', 'next'] as const) if (surface !== 'terminal') expect(await ui.find({ type: 'Button', key })).toBeDefined()
    for (const key of ['shuffle', 'repeat'] as const) expect(await ui.find({ type: 'Button', key })).toBeUndefined()
    if (surface === 'desktop') expect((await ui.findAll({ type: 'Svg' })).map(e => e.props?.alt)).toEqual(['Previous', 'Pause', 'Next', 'playing'])
    await ui.unmount()
  }
})

test('a two-cell windows glyph gets a four-cell button, so the gaps stay even', async () => {
  expect(transportColumns(false)).toBe(15)
  expect(transportColumns(true)).toBe(17)
})
