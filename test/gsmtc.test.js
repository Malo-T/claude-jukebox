const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const stateFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-smtc-')), 'state.json');
process.env.FAKE_SMTC_STATE = stateFile;
process.env.JUKEBOX_SMTC = path.join(__dirname, '..', 'smtc', 'fake.js');
const { PlayerOffline } = require('../lib/errors');
const gsmtc = require('../lib/backend/gsmtc');

const SPOTIFY = { state: 'paused', title: 'Song', artist: 'Band', album: 'LP', position: 12, duration: 245, shuffle: false, repeat: 'none', volume: 40 };
const write = state => fs.writeFileSync(stateFile, JSON.stringify(state));
const calls = () => JSON.parse(fs.readFileSync(stateFile, 'utf8')).calls;
test.beforeEach(() => write({ players: { 'Spotify.exe': { ...SPOTIFY }, 'Microsoft.ZuneMusic': { ...SPOTIFY, shuffle: null, volume: null } } }));

test('lists the media sessions by app id, and the band reaches them by that id', async () => {
    assert.deepEqual(await gsmtc.list(), ['Spotify.exe', 'Microsoft.ZuneMusic']);
    assert.equal(gsmtc.address('Spotify.exe'), 'Spotify.exe');
});

test('status takes the shape of the MPRIS one, with no link or track id', async () => {
    assert.deepEqual(await gsmtc.status('Spotify.exe'), {
        state: 'paused', playing: false, title: 'Song', artist: 'Band', album: 'LP', position: 12, duration: 245,
        volume: 40, shuffle: false, repeat: 'none', link: null, trackId: null,
    });
    assert.equal((await gsmtc.status('Microsoft.ZuneMusic')).shuffle, null);
});

test('transport calls reach the helper with its own words', async () => {
    await gsmtc.control('Spotify.exe', 'toggle');
    assert.equal((await gsmtc.status('Spotify.exe')).playing, true);
    await gsmtc.seek('Spotify.exe', null, 90.4);
    assert.equal(await gsmtc.setShuffle('Spotify.exe'), true);
    assert.equal(await gsmtc.setShuffle('Spotify.exe', false), false);
    assert.equal(await gsmtc.setVolume('Spotify.exe', 55), 55);
    assert.deepEqual(calls().filter(c => c[0] !== 'status'), [
        ['control', 'Spotify.exe', 'toggle'], ['seek', 'Spotify.exe', '90'],
        ['shuffle', 'Spotify.exe', 'toggle'], ['shuffle', 'Spotify.exe', 'off'], ['volume', 'Spotify.exe', '55'],
    ]);
});

test('a session that is gone is PlayerOffline, a refused action a plain error', async () => {
    await assert.rejects(gsmtc.status('Gone.exe'), e => e instanceof PlayerOffline && /no media session/.test(e.message));
    await assert.rejects(gsmtc.setShuffle('Microsoft.ZuneMusic', true), e => !(e instanceof PlayerOffline) && /does not expose shuffle/.test(e.message));
    await assert.rejects(gsmtc.control('Spotify.exe', 'stop'), /unknown action/);
    await assert.rejects(gsmtc.raise('Spotify.exe'), /not available on Windows/);
});

test('without a helper, every call says how to get one', async () => {
    const saved = process.env.JUKEBOX_SMTC;
    delete process.env.JUKEBOX_SMTC;
    try {
        await assert.rejects(gsmtc.list(), /jukebox-smtc.exe is not installed: set JUKEBOX_SMTC/);
    } finally {
        process.env.JUKEBOX_SMTC = saved;
    }
});

test('the CLI drives a Windows session end to end: browsers left out, seek with no track id', async () => {
    process.env.JUKEBOX_PLATFORM = 'win32';
    process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-smtc-cfg-'));
    process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-smtc-st-'));
    for (const m of ['../lib/backend', '../lib/player']) delete require.cache[require.resolve(m)];
    const player = require('../lib/player');
    write({ players: { MSEdge: { ...SPOTIFY, state: 'playing' }, 'Spotify.exe': { ...SPOTIFY } } });
    const listing = await player.players();
    assert.deepEqual([listing.backend, listing.helper], ['gsmtc', process.env.JUKEBOX_SMTC]);
    assert.deepEqual(listing.players.map(p => p.id), ['Spotify.exe']);
    assert.equal(await player.seek('1:30'), 90);
    assert.equal((await player.status()).position, 90);
});
