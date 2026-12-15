const test = require('node:test');
const assert = require('node:assert');
const { forPlatform } = require('../lib/backend');

const INTERFACE = ['list', 'status', 'control', 'seek', 'setVolume', 'setShuffle', 'raise', 'quit', 'address'];

test('every backend has the whole interface', () => {
    for (const platform of ['linux', 'win32', 'darwin']) {
        const b = forPlatform(platform);
        for (const fn of INTERFACE) assert.equal(typeof b[fn], 'function', `${platform}: ${fn}`);
    }
});

test('linux drives MPRIS and hands the band the full bus name', () => {
    const b = forPlatform('linux');
    assert.equal(b.name, 'mpris');
    assert.equal(b.address('vlc'), 'org.mpris.MediaPlayer2.vlc');
});

test('an OS without a backend fails each call with a clear message', async () => {
    const b = forPlatform('darwin');
    await assert.rejects(b.list(), /darwin is not supported/);
    await assert.rejects(b.control('x', 'play'), /darwin is not supported/);
});

test('windows drives the media sessions through the helper', () => {
    const b = forPlatform('win32');
    assert.equal(b.name, 'gsmtc');
    assert.equal(b.address('Spotify.exe'), 'Spotify.exe');
});
