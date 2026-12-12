const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');

process.env.XDG_STATE_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-prefs-'));
process.env.XDG_CONFIG_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-prefs-cfg-'));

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
const prefs = require('../lib/prefs');

test.beforeEach(() => { bus.names = []; bus.playing = new Set(); fs.rmSync(prefs.file(), { force: true }); delete process.env.JUKEBOX_PLAYER; });

test('hide and show only touch the hidden flag', async () => {
    prefs.save({ player: 'vlc' });
    player.setHidden(true);
    assert.deepEqual(prefs.load(), { player: 'vlc', hidden: true });
    assert.equal((await player.players()).hidden, true);
    player.setHidden(false);
    assert.deepEqual(prefs.load(), { player: 'vlc' });
    assert.equal((await player.players()).hidden, false);
});

test('use fixes the player the commands drive, even over a playing one', async () => {
    bus.names = ['vlc', 'mpv'];
    bus.playing = new Set(['mpv']);
    assert.equal((await player.status()).player, 'mpv');
    assert.equal(await player.use('vlc'), 'vlc');
    assert.equal((await player.status()).player, 'vlc');
    assert.equal((await player.players()).target, 'vlc');
});

test('a chosen player that is not running falls back to the automatic choice', async () => {
    bus.names = ['mpv'];
    await player.use('deezer-tui'); // registered, so accepted before it starts
    assert.equal((await player.status()).player, 'mpv');
});

test('use refuses an unknown name and auto clears the choice', async () => {
    bus.names = ['vlc'];
    await assert.rejects(player.use('nope'), /neither a supported player nor a running MPRIS player/);
    await player.use('vlc');
    assert.equal(await player.use('auto'), null);
    assert.equal(prefs.load().player, undefined);
});

test('JUKEBOX_PLAYER still wins over use', async () => {
    bus.names = ['vlc', 'mpv'];
    await player.use('vlc');
    process.env.JUKEBOX_PLAYER = 'mpv';
    assert.equal((await player.status()).player, 'mpv');
});
