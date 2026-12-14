const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');

process.env.XDG_STATE_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-settings-'));
const prefs = require('../lib/prefs');
const settings = require('../lib/settings');

test.beforeEach(() => fs.rmSync(prefs.file(), { force: true }));

test('a setting is stored under band and leaves the other prefs alone', () => {
    prefs.save({ player: 'vlc' });
    settings.set('width', '70');
    settings.set('icon', 'wave');
    assert.deepEqual(prefs.load(), { player: 'vlc', band: { width: 70, icon: 'wave' } });
    assert.deepEqual(settings.load(), { width: 70, icon: 'wave' });
});

test('default removes the key, and the band key once empty', () => {
    settings.set('buttons', 'right');
    settings.set('buttons', 'default');
    assert.deepEqual(prefs.load(), {});
});

test('bad values and unknown keys are refused', () => {
    assert.throws(() => settings.set('width', '5'), /20 to 200/);
    assert.throws(() => settings.set('width', 'wide'), /whole number/);
    assert.throws(() => settings.set('icon', 'disco'), /braille/);
    assert.throws(() => settings.set('colour', 'red'), /unknown setting/);
    assert.throws(() => settings.set('colour', 'default'), /unknown setting/);
});

test('a hand-edited file keeps only what still fits', () => {
    prefs.save({ band: { width: 'x', icon: 'mirror', other: 1 } });
    assert.deepEqual(settings.load(), { icon: 'mirror' });
});

test('players() hands the band its settings, and the players setting wins over the flag', async () => {
    const mprisPath = require.resolve('../lib/mpris');
    const real = require(mprisPath);
    require.cache[mprisPath].exports = { ...real, list: async () => ['vlc', 'deezer_tui'], running: async n => n.filter(x => x === 'deezer_tui') };
    delete require.cache[require.resolve('../lib/player')];
    const player = require('../lib/player');
    settings.set('width', '60');
    const first = await player.players();
    assert.deepEqual(first.band, { width: 60 });
    assert.equal(first.players.length, 2);
    settings.set('players', 'supported');
    assert.deepEqual((await player.players()).players.map(p => p.id), ['deezer-tui']);
    settings.set('players', 'all');
    assert.equal((await player.players({ supported: true })).players.length, 2);
});

test('separator takes every style of the list, and name takes a position', () => {
    for (const v of settings.SEPARATORS) assert.equal(settings.set('separator', v), v);
    assert.throws(() => settings.set('separator', 'none'), /separator takes space, line/);
    for (const v of settings.NAMES) assert.equal(settings.set('name', v), v);
    assert.throws(() => settings.set('name', 'on'), /none, left, center, right/);
});

test('the desktop settings take their own values', () => {
    settings.set('accent', 'green');
    settings.set('size', 'large');
    settings.set('equalizer', 'off');
    assert.deepEqual(settings.load(), { accent: 'green', size: 'large', equalizer: 'off' });
    assert.throws(() => settings.set('accent', 'purple'), /blue/);
    assert.throws(() => settings.set('size', 'huge'), /small/);
});
