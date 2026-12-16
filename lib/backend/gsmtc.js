// Windows backend: the media sessions Windows shows in its volume flyout (GSMTC), through jukebox-smtc.exe,
// one process per call (smtc/PROTOCOL.md). A player is its app id (Spotify.exe), so `address` is the id itself.
const { execFile } = require('child_process');
const { PlayerOffline } = require('../errors');
const { install } = require('./smtc-install');

const PROTOCOL = 1;
const ACTIONS = ['toggle', 'play', 'pause', 'next', 'prev'];

// JUKEBOX_SMTC points at a helper (a build, or the fake of the tests); else the exe of this version's release,
// downloaded on first use. Not on Linux, where JUKEBOX_PLATFORM=win32 would fetch an exe it cannot run.
async function helper() {
    if (process.env.JUKEBOX_SMTC) return process.env.JUKEBOX_SMTC;
    if (process.platform !== 'win32' && !process.env.JUKEBOX_RELEASES) throw new Error('jukebox-smtc.exe is not installed: set JUKEBOX_SMTC to its path');
    return install();
}

// Resolves with the JSON the helper printed; its error document becomes PlayerOffline or an Error.
async function call(...args) {
    const file = await helper();
    return new Promise((resolve, reject) => {
        execFile(file, args.map(String), { timeout: 5000, windowsHide: true }, (err, stdout) => {
            let doc;
            try { doc = JSON.parse(stdout); } catch {
                reject(new Error(`jukebox-smtc ${args[0]} failed${err ? `: ${err.message}` : ''}`));
                return;
            }
            if (doc.error) reject(doc.error.code === 'offline' ? new PlayerOffline(doc.error.message) : new Error(doc.error.message));
            else resolve(doc);
        });
    });
}

let checked;
// Once per process: a helper from another plugin version may speak another protocol.
function ready() {
    checked ??= call('version').then(v => {
        if (v.protocol !== PROTOCOL) throw new Error(`jukebox-smtc speaks protocol ${v.protocol}, this plugin needs ${PROTOCOL}`);
    });
    checked.catch(() => { checked = undefined; });
    return checked;
}
const run = async (...args) => { await ready(); return call(...args); };

async function list() {
    return (await run('list')).players.map(p => p.id);
}

async function status(id) {
    const s = await run('status', id);
    return {
        state: s.state,
        playing: s.state === 'playing',
        title: s.title ?? null,
        artist: s.artist || null,
        album: s.album || null,
        position: s.position ?? 0,
        duration: s.duration ?? 0,
        volume: s.volume ?? null,
        shuffle: s.shuffle ?? null,
        repeat: s.repeat ?? null,
        link: null,
        trackId: null,
    };
}

async function control(id, action) {
    if (!ACTIONS.includes(action)) throw new Error(`unknown action: ${action}`);
    await run('control', id, action);
}

function setVolume(id, volume) {
    const v = Number(volume);
    if (!Number.isFinite(v) || v < 0 || v > 100) throw new Error('volume must be between 0 and 100');
    return run('volume', id, Math.round(v)).then(r => r.volume);
}

const setShuffle = async (id, on) => (await run('shuffle', id, on === undefined ? 'toggle' : on ? 'on' : 'off')).shuffle;
// GSMTC moves within the current track: no track id to pass.
const seek = async (id, _trackId, seconds) => { await run('seek', id, Math.round(seconds)); };
const refuse = what => async () => { throw new Error(`${what} is not available on Windows`); };

module.exports = {
    name: 'gsmtc', list, status, control, seek, setVolume, setShuffle, version: () => call('version'),
    raise: refuse('Showing the player window'), quit: refuse('Quitting the player'),
    address: id => id,
    helper,
    PROTOCOL,
};
