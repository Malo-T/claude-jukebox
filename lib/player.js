// Drives the Deezer app over MPRIS (D-Bus). OpenUri and Playlists come from
// the fork's patches 20 and 21; the rest is upstream deezer-linux.
const dbus = require('dbus-next');
const { Variant } = dbus;

const SERVICE = 'org.mpris.MediaPlayer2.deezer';
const PATH = '/org/mpris/MediaPlayer2';
const PLAYER = 'org.mpris.MediaPlayer2.Player';
const PLAYLISTS = 'org.mpris.MediaPlayer2.Playlists';
const PLAY_TYPES = ['track', 'album', 'playlist', 'artist'];
const SEARCH_TYPES = ['track', 'album', 'artist', 'playlist'];

class PlayerOffline extends Error { }

async function connect(fn) {
    const bus = dbus.sessionBus();
    try {
        let obj;
        try {
            obj = await bus.getProxyObject(SERVICE, PATH);
        } catch {
            throw new PlayerOffline('Deezer is not running (start it with bin/deezer-native)');
        }
        const iface = name => obj.getInterface(name);
        const props = obj.getInterface('org.freedesktop.DBus.Properties');
        const get = async (i, p) => unwrap(await props.Get(i, p));
        const set = (i, p, sig, v) => props.Set(i, p, new Variant(sig, v));
        return await fn({ iface, get, set });
    } finally {
        bus.disconnect();
    }
}

function unwrap(v) {
    if (v instanceof Variant) return unwrap(v.value);
    if (typeof v === 'bigint') return Number(v);
    if (Array.isArray(v)) return v.map(unwrap);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unwrap(x)]));
    return v;
}

const status = () => connect(async ({ get }) => {
    const [meta, state, position, volume, shuffle, loop] = await Promise.all([
        get(PLAYER, 'Metadata'), get(PLAYER, 'PlaybackStatus'), get(PLAYER, 'Position'),
        get(PLAYER, 'Volume'), get(PLAYER, 'Shuffle'), get(PLAYER, 'LoopStatus'),
    ]);
    return {
        state: state.toLowerCase(),
        playing: state === 'Playing',
        title: meta['xesam:title'] || null,
        artist: (meta['xesam:artist'] || []).join(', ') || null,
        album: meta['xesam:album'] || null,
        position: Math.round(position / 1e6),
        duration: Math.round((meta['mpris:length'] || 0) / 1e6),
        volume: Math.round(volume * 100),
        shuffle,
        repeat: loop.toLowerCase(),
        link: meta['xesam:url'] || null,
    };
});

const METHODS = { toggle: 'PlayPause', play: 'Play', pause: 'Pause', next: 'Next', prev: 'Previous' };

const control = action => connect(({ iface }) => {
    const method = METHODS[action];
    if (!method) throw new Error(`unknown action: ${action}`);
    return iface(PLAYER)[method]();
});

const raise = () => connect(({ iface }) => iface('org.mpris.MediaPlayer2').Raise());

function setVolume(volume) {
    const v = Number(volume);
    if (!Number.isFinite(v) || v < 0 || v > 100) throw new Error('volume must be between 0 and 100');
    return connect(({ set }) => set(PLAYER, 'Volume', 'd', v / 100));
}

const setShuffle = on => connect(async ({ get, set }) => {
    const value = on === undefined ? !(await get(PLAYER, 'Shuffle')) : !!on;
    await set(PLAYER, 'Shuffle', 'b', value);
    return value;
});

// For an artist, radio (default) plays their mix, otherwise their top tracks.
function play({ type, id, radio }) {
    if (!PLAY_TYPES.includes(type)) throw new Error(`type must be one of ${PLAY_TYPES.join(', ')}`);
    if (!/^\d{1,20}$/.test(String(id))) throw new Error('id must be a numeric Deezer id');
    const suffix = type === 'artist' && radio === false ? '/top_track' : '';
    return connect(({ iface }) => iface(PLAYER).OpenUri(`https://www.deezer.com/${type}/${id}${suffix}`));
}

const myPlaylists = () => connect(async ({ iface }) => {
    const list = unwrap(await iface(PLAYLISTS).GetPlaylists(0, 10000, 'UserDefined', false));
    return list.map(([path, title]) => ({ id: path.split('/p').pop(), title }));
});

async function search({ query, type = 'track', limit = 10 }) {
    const q = String(query || '').trim();
    if (!q) throw new Error('query is required');
    if (!SEARCH_TYPES.includes(type)) throw new Error(`type must be one of ${SEARCH_TYPES.join(', ')}`);
    const n = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
    const endpoint = type === 'track' ? 'search' : `search/${type}`;
    const body = await (await fetch(`https://api.deezer.com/${endpoint}?q=${encodeURIComponent(q)}&limit=${n}`)).json();
    if (body.error) throw new Error(body.error.message || 'search failed');
    return body.data.map(it => {
        switch (type) {
            case 'track': return { type, id: String(it.id), title: it.title, artist: it.artist?.name, album: it.album?.title, duration: it.duration };
            case 'album': return { type, id: String(it.id), title: it.title, artist: it.artist?.name, tracks: it.nb_tracks };
            case 'artist': return { type, id: String(it.id), name: it.name, fans: it.nb_fan };
            case 'playlist': return { type, id: String(it.id), title: it.title, tracks: it.nb_tracks, owner: it.user?.name };
        }
    });
}

module.exports = { status, control, raise, setVolume, setShuffle, play, myPlaylists, search, PlayerOffline };
