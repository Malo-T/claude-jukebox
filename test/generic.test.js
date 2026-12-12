const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');

process.env.XDG_CONFIG_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-generic-'));
process.env.XDG_STATE_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-generic-state-'));
const writeConfig = cfg => {
    fs.mkdirSync(path.join(process.env.XDG_CONFIG_HOME, 'jukebox'), { recursive: true });
    fs.writeFileSync(path.join(process.env.XDG_CONFIG_HOME, 'jukebox', 'config.json'), JSON.stringify(cfg));
};

// A fake session bus: `names` are the MPRIS players on it, `playing` the ones that play.
const bus = { names: [], playing: new Set() };
const mprisPath = require.resolve('../lib/mpris');
const real = require(mprisPath);
require.cache[mprisPath].exports = {
    ...real,
    list: async () => bus.names,
    running: async names => names.filter(n => bus.names.includes(n)),
    status: async name => ({ playing: bus.playing.has(name), title: 't', state: 'playing' }),
};
const player = require('../lib/player');
const generic = require('../lib/generic');

test.beforeEach(() => { bus.names = []; bus.playing = new Set(); writeConfig({}); delete process.env.JUKEBOX_PLAYER; });

test('browsers are ignored by default, other players are not', () => {
    for (const n of ['firefox.instance_1_42', 'chromium.instance7', 'chrome.instance9', 'plasma-browser-integration', 'Brave.instance1']) {
        assert.equal(generic.ignored(n, {}), true, n);
    }
    for (const n of ['vlc', 'spotify', 'mpv', 'strawberry']) assert.equal(generic.ignored(n, {}), false, n);
});

test('ignore adds globs and allow lifts one', () => {
    assert.equal(generic.ignored('mpv', { ignore: ['mp*'] }), true);
    assert.equal(generic.ignored('firefox.instance1', { allow: 'firefox*' }), false);
});

test('a generic player is picked and reports transport only', async () => {
    bus.names = ['vlc'];
    const s = await player.status();
    assert.equal(s.player, 'vlc');
    assert.deepEqual(s.capabilities, ['transport']);
    assert.equal(s.link, null);
});

test('a browser alone is not a player', async () => {
    bus.names = ['firefox.instance_1_42'];
    await assert.rejects(player.status(), /No player is running/);
});

test('generic: false restores the registered players only', async () => {
    writeConfig({ generic: false });
    bus.names = ['vlc'];
    await assert.rejects(player.status(), /No player is running/);
});

test('the playing player wins, a registered one comes first otherwise', async () => {
    bus.names = ['vlc', 'deezer_tui'];
    assert.equal((await player.status()).player, 'deezer-tui');
    bus.playing = new Set(['vlc']);
    assert.equal((await player.status()).player, 'vlc');
});

test('JUKEBOX_PLAYER accepts any bus name', async () => {
    bus.names = ['vlc', 'deezer_tui'];
    process.env.JUKEBOX_PLAYER = 'vlc';
    assert.equal((await player.status()).player, 'vlc');
});

test('playlists and play by id need a supported player', async () => {
    bus.names = ['vlc'];
    await assert.rejects(player.myPlaylists(), /needs a supported player/);
    await assert.rejects(player.play({ type: 'track', id: '1' }), /needs a supported player/);
});

test('an untagged local file is titled by its file name', () => {
    const { titleOf } = real;
    assert.equal(titleOf({ 'xesam:title': 'One More Time' }), 'One More Time');
    assert.equal(titleOf({ 'xesam:url': 'file:///home/m/Music/Nuit%20blanche.flac' }), 'Nuit blanche');
    assert.equal(titleOf({ 'xesam:url': 'https://example.com/stream' }), null);
    assert.equal(titleOf({}), null);
});

test('the instance alias of a player is not listed twice', async () => {
    bus.names = ['vlc', 'vlc.instance4242'];
    assert.deepEqual((await player.players()).players.map(p => p.id), ['vlc']);
    bus.names = ['mpd.instance7'];
    assert.deepEqual((await player.players()).players.map(p => p.id), ['mpd.instance7']);
});

test('players() gives the band the full bus names, and supported leaves out generic players', async () => {
    bus.names = ['vlc', 'deezer_tui'];
    const all = await player.players();
    assert.deepEqual(all.players.map(p => [p.id, p.bus, p.generic]), [
        ['deezer-tui', 'org.mpris.MediaPlayer2.deezer_tui', false],
        ['vlc', 'org.mpris.MediaPlayer2.vlc', true],
    ]);
    assert.deepEqual((await player.players({ supported: true })).players.map(p => p.id), ['deezer-tui']);
});
