// Generic MPRIS client: everything here works for any player that implements
// org.mpris.MediaPlayer2.Player. The bus name picks the player.
const dbus = require('dbus-next');
const { Variant } = dbus;

const PREFIX = 'org.mpris.MediaPlayer2.';
const PATH = '/org/mpris/MediaPlayer2';
const ROOT = 'org.mpris.MediaPlayer2';
const PLAYER = 'org.mpris.MediaPlayer2.Player';

class PlayerOffline extends Error { }

function unwrap(v) {
    if (v instanceof Variant) return unwrap(v.value);
    if (typeof v === 'bigint') return Number(v);
    if (Array.isArray(v)) return v.map(unwrap);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unwrap(x)]));
    return v;
}

// An unreachable bus comes as an 'error' event, fatal when unheard: reject fn instead (keeps the MCP server up).
async function session(fn) {
    const bus = dbus.sessionBus();
    const lost = new Promise((_, reject) => bus.on('error', e => reject(new Error(`cannot reach the D-Bus session bus: ${e.message}`))));
    lost.catch(() => { });
    try {
        return await Promise.race([fn(bus), lost]);
    } finally {
        try { bus.disconnect(); } catch { }
    }
}

// Every MPRIS player on the session bus, as the suffix after org.mpris.MediaPlayer2.
async function list() {
    return session(async bus => {
        const obj = await bus.getProxyObject('org.freedesktop.DBus', '/org/freedesktop/DBus');
        const owned = await obj.getInterface('org.freedesktop.DBus').ListNames();
        return owned.filter(n => n.startsWith(PREFIX)).map(n => n.slice(PREFIX.length));
    });
}

// Bus names among `names` (suffixes after org.mpris.MediaPlayer2.) that have an owner right now.
async function running(names) {
    const up = new Set(await list());
    return names.filter(n => up.has(n));
}

async function connect(name, fn) {
    return session(async bus => {
        let obj;
        try {
            obj = await bus.getProxyObject(PREFIX + name, PATH);
        } catch {
            throw new PlayerOffline(`no MPRIS player named ${name} on the session bus`);
        }
        const iface = i => obj.getInterface(i);
        const props = obj.getInterface('org.freedesktop.DBus.Properties');
        const get = async (i, p) => unwrap(await props.Get(i, p));
        const set = (i, p, sig, v) => props.Set(i, p, new Variant(sig, v));
        return await fn({ iface, get, set });
    });
}

// An untagged file has no xesam:title: fall back to its file name so the track still counts as loaded.
function titleOf(meta) {
    if (meta['xesam:title']) return meta['xesam:title'];
    const url = meta['xesam:url'];
    if (typeof url !== 'string' || !url.startsWith('file:')) return null;
    try { return decodeURIComponent(url.split('/').pop()).replace(/\.[^./]+$/, '') || null; } catch { return null; }
}

const status = name => connect(name, async ({ get }) => {
    const [meta, state, position, volume, shuffle, loop] = await Promise.all([
        get(PLAYER, 'Metadata'), get(PLAYER, 'PlaybackStatus'), get(PLAYER, 'Position'),
        get(PLAYER, 'Volume'), get(PLAYER, 'Shuffle'), get(PLAYER, 'LoopStatus'),
    ]);
    return {
        state: state.toLowerCase(),
        playing: state === 'Playing',
        title: titleOf(meta),
        artist: (meta['xesam:artist'] || []).join(', ') || null,
        album: meta['xesam:album'] || null,
        position: Math.round(position / 1e6),
        duration: Math.round((meta['mpris:length'] || 0) / 1e6),
        volume: Math.round(volume * 100),
        shuffle,
        repeat: loop.toLowerCase(),
        link: meta['xesam:url'] || null,
        trackId: meta['mpris:trackid'] || null,
    };
});

const METHODS = { toggle: 'PlayPause', play: 'Play', pause: 'Pause', next: 'Next', prev: 'Previous' };

function control(name, action) {
    const method = METHODS[action];
    if (!method) throw new Error(`unknown action: ${action}`);
    return connect(name, ({ iface }) => iface(PLAYER)[method]());
}

const raise = name => connect(name, ({ iface }) => iface(ROOT).Raise());
const quit = name => connect(name, ({ iface }) => iface(ROOT).Quit());

function setVolume(name, volume) {
    const v = Number(volume);
    if (!Number.isFinite(v) || v < 0 || v > 100) throw new Error('volume must be between 0 and 100');
    return connect(name, ({ set }) => set(PLAYER, 'Volume', 'd', v / 100));
}

const setShuffle = (name, on) => connect(name, async ({ get, set }) => {
    const value = on === undefined ? !(await get(PLAYER, 'Shuffle')) : !!on;
    await set(PLAYER, 'Shuffle', 'b', value);
    return value;
});

// MPRIS wants the track's object path along with the position, in microseconds.
const seek = (name, trackId, seconds) => connect(name, ({ iface }) => iface(PLAYER).SetPosition(trackId, BigInt(Math.round(seconds * 1e6))));

const openUri = (name, uri) => connect(name, ({ iface }) => iface(PLAYER).OpenUri(uri));

module.exports = {
    list, titleOf, PREFIX, PLAYER, PlayerOffline, unwrap, running, connect, status, control, raise, quit, setVolume, setShuffle, openUri, seek };
