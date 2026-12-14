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
