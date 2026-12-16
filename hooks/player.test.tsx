import { expect, test } from 'claude-code/testing'

const BAND = { plugin: 'jukebox', component: 'AbovePrompt', surface: 'terminal', props: { bodyColumns: 80, hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, scroll: { offset: 0, bodyRows: 4 }, view: {} } } as const
const BUS = 'org.mpris.MediaPlayer2.test'
const sleep = (ms: number) => new Promise(r => setTimeout(() => r(undefined), ms))

const signal = (props: Record<string, unknown>) => JSON.stringify({
  type: 'signal', member: 'PropertiesChanged', path: '/org/mpris/MediaPlayer2',
  payload: { type: 'sa{sv}as', data: ['org.mpris.MediaPlayer2.Player', props, []] },
}) + '\n'

test('a burst of bus signals costs one players list and folded reads; position ticks cost nothing', async ($, on) => {
  const store = new Map<string, { value: unknown; version: number }>()
  on('state.get', (_, e: any) => ({ value: store.get(e.key) ?? { value: null, version: 1 } }))
  on('state.set', (_, e: any) => {
    const version = (store.get(e.key)?.version ?? 1) + 1
    store.set(e.key, { value: e.value, version })
    return { value: { isSet: true, version } } as any
  })
  const calls = { list: 0, read: 0 }
  on('process.run', async (_, e) => {
    const args = e.argv.join(' ')
    await sleep(20)
    if (args.includes('player list')) {
      calls.list++
      return { value: { exitCode: 0, stdout: JSON.stringify({ hidden: false, target: null, players: [{ id: 'test', bus: BUS, generic: true }] }), stderr: '' } } as any
    }
    calls.read++
    const all = { Metadata: { type: 'a{sv}', data: { 'xesam:title': { type: 's', data: 'Song' } } }, PlaybackStatus: { type: 's', data: 'Playing' } }
    return { value: { exitCode: 0, stdout: JSON.stringify({ type: 'a{sv}', data: [all] }), stderr: '' } } as any
  })
  on('process.spawn', async function* () {
    await sleep(10)
    // Five track changes, the second cut across two chunks, then a minute of position ticks.
    const burst = Array.from({ length: 5 }, () => signal({ Metadata: {} })).join('')
    yield { stream: 'stdout' as const, text: burst.slice(0, 400) }
    yield { stream: 'stdout' as const, text: burst.slice(400) }
    await sleep(200)
    const settled = { ...calls }
    for (let i = 0; i < 60; i++) yield { stream: 'stdout' as const, text: signal({ Position: { type: 'x', data: i * 1e6 } }) }
    await sleep(200)
    expect(calls).toEqual(settled)
    return { value: { exitCode: 0 } } as any
  })

  // An empty band starts the watcher and the first read.
  const ui = await $.ui.mount(BAND)
  await sleep(600)
  await ui.unmount()
  expect(calls.list).toBe(1)
  expect(calls.read).toBeLessThanOrEqual(3)
  expect([...store.values()].some(v => (v.value as any)?.title === 'Song')).toBe(true)
})

test('an OS without a transport runs no busctl and keeps the band empty', async ($, on) => {
  on('session.info', () => ({ value: { platform: 'windows' } }) as any)
  const argv: string[] = []
  on('process.run', async (_, e) => {
    argv.push(e.argv[0] === 'node' ? 'node' : e.argv[0]!)
    const listing = { hidden: false, target: null, players: [{ id: 'spotify', bus: 'Spotify', generic: true }] }
    return { value: { exitCode: 0, stdout: JSON.stringify(listing), stderr: '' } } as any
  })
  on('process.spawn', async function* () {
    argv.push('spawn')
    return { value: { exitCode: 0 } } as any
  })
  const ui = await $.ui.mount(BAND)
  await sleep(300)
  await ui.unmount()
  expect(argv.includes('busctl')).toBe(false)
  expect(argv.includes('spawn')).toBe(false)
})

test('on Windows the band reads and watches through the helper the players list names', async ($, on) => {
  on('session.info', () => ({ value: { platform: 'windows' } }) as any)
  const store = new Map<string, { value: unknown; version: number }>()
  on('state.get', (_, e: any) => ({ value: store.get(e.key) ?? { value: null, version: 1 } }))
  on('state.set', (_, e: any) => {
    const version = (store.get(e.key)?.version ?? 1) + 1
    store.set(e.key, { value: e.value, version })
    return { value: { isSet: true, version } } as any
  })
  const HELPER = 'C:\\jukebox\\jukebox-smtc.exe'
  const runs: string[] = []
  let title = 'First'
  on('process.run', async (_, e) => {
    if (e.argv.join(' ').includes('player list')) {
      const listing = { hidden: false, target: null, backend: 'gsmtc', helper: HELPER, players: [{ id: 'Spotify.exe', bus: 'Spotify.exe', generic: true }] }
      return { value: { exitCode: 0, stdout: JSON.stringify(listing), stderr: '' } } as any
    }
    runs.push(e.argv.join(' '))
    const s = { state: 'playing', title, artist: 'Band', shuffle: true, repeat: 'track' }
    return { value: { exitCode: 0, stdout: JSON.stringify(s), stderr: '' } } as any
  })
  const watched: string[] = []
  on('process.spawn', async function* (_, e: any) {
    watched.push(e.argv.join(' '))
    await sleep(100)
    title = 'Second'
    yield { stream: 'stdout' as const, text: '{"event":"state","id":"Spotify.exe"}\r\n' }
    await sleep(200)
    return { value: { exitCode: 0 } } as any
  })
  const ui = await $.ui.mount(BAND)
  await sleep(500)
  await ui.unmount()
  // Glyphs the Windows console fonts have, a space each side. Drawn again, now that a track is stored.
  const again = await $.ui.mount(BAND)
  expect((await again.findAll({ type: 'Text', in: 'transport' })).map(t => t.text)).toEqual([' ◄◄ ', ' ■ ', ' ►► ', ' ≈ ', ' ∞¹'])
  await again.unmount()
  expect(watched).toEqual([`${HELPER} watch`])
  expect(runs.every(r => r === `${HELPER} status Spotify.exe`)).toBe(true)
  const now = [...store.values()].map(v => v.value as any).find(v => v?.title)
  expect(now).toMatchObject({ title: 'Second', isShuffled: true, loop: 'Track', bus: 'Spotify.exe' })
})
