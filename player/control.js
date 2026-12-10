// Local control socket: one JSON request per line, one JSON reply per line.
// Every command maps to a fixed page snippet; arguments are validated, never evaluated.
const net = require('net'),
    fs = require('fs'),
    path = require('path');

const SOCKET = path.join(process.env.XDG_RUNTIME_DIR || '/tmp', 'claude-deezer.sock');
const PLAY_TYPES = ['track', 'album', 'playlist', 'artist'];
const SEARCH_TYPES = ['track', 'album', 'artist', 'playlist'];

const STATUS_JS = `(() => {
    const id = dzPlayer.getSongId();
    return {
        playing: dzPlayer.isPlaying(),
        title: dzPlayer.getSongTitle() || null,
        artist: dzPlayer.getArtistName() || null,
        album: dzPlayer.getAlbumTitle() || null,
        trackId: id || null,
        position: Math.round(dzPlayer.getPosition() || 0),
        duration: Math.round(Number(dzPlayer.getDuration()) || 0),
        volume: Math.round((dzPlayer.getVolume() || 0) * 100),
        shuffle: dzPlayer.isShuffle(),
        queueIndex: dzPlayer.getTrackListIndex(),
        queueLength: dzPlayer.getNbSongs(),
        link: id ? 'https://www.deezer.com/track/' + id : null
    };
})()`;

const GW_JS = `async (method, params) => {
    const call = async (m, p, token) => (await (await fetch(
        '/ajax/gw-light.php?method=' + m + '&input=3&api_version=1.0&api_token=' + (token || ''),
        { method: 'POST', credentials: 'include', body: JSON.stringify(p || {}) })).json());
    const user = await call('deezer.getUserData');
    const uid = user.results.USER.USER_ID;
    if (!uid) throw new Error('not logged in to Deezer');
    return call(method, Object.assign({ USER_ID: uid }, params), user.results.checkForm);
}`;

const MY_PLAYLISTS_JS = `(${GW_JS})('deezer.pageProfile', { tab: 'playlists', nb: 500 }).then(r => {
    if (r.error && Object.keys(r.error).length) throw new Error(JSON.stringify(r.error));
    return r.results.TAB.playlists.data.map(p => ({
        id: p.PLAYLIST_ID, title: p.TITLE, tracks: p.NB_SONG
    }));
})`;

function digits(v, name) {
    const s = String(v ?? '');
    if (!/^\d{1,20}$/.test(s)) throw new Error(`${name} must be a numeric Deezer id`);
    return s;
}

async function search(args) {
    const q = String(args.query || '').trim();
    if (!q) throw new Error('query is required');
    const type = args.type || 'track';
    if (!SEARCH_TYPES.includes(type)) throw new Error(`type must be one of ${SEARCH_TYPES.join(', ')}`);
    const limit = Math.min(Math.max(parseInt(args.limit, 10) || 10, 1), 50);
    const endpoint = type === 'track' ? 'search' : `search/${type}`;
    const res = await fetch(`https://api.deezer.com/${endpoint}?q=${encodeURIComponent(q)}&limit=${limit}`);
    const body = await res.json();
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

function playJs(args) {
    const type = args.type;
    if (!PLAY_TYPES.includes(type)) throw new Error(`type must be one of ${PLAY_TYPES.join(', ')}`);
    const id = digits(args.id, 'id');
    // For an artist, radio=true plays the artist mix; otherwise their top tracks.
    const opts = {
        type, id, radio: type === 'artist' && args.radio !== false,
        context: { ID: id, TYPE: `${type}_page`, CONTEXT_ID: '' }
    };
    return `dzPlayer.play(${JSON.stringify(opts)}), true`;
}

function volumeJs(args) {
    const v = Number(args.volume);
    if (!Number.isFinite(v) || v < 0 || v > 100) throw new Error('volume must be between 0 and 100');
    return `dzPlayer.control.setVolume(${v / 100}), true`;
}

const COMMANDS = {
    status: () => STATUS_JS,
    toggle: () => 'dzPlayer.control.togglePause(), true',
    play: () => 'dzPlayer.control.play(), true',
    pause: () => 'dzPlayer.control.pause(), true',
    next: () => 'dzPlayer.control.nextSong(), true',
    prev: () => 'dzPlayer.control.prevSong(), true',
    volume: volumeJs,
    shuffle: args => `dzPlayer.control.setShuffle(${args.on === undefined ? '!dzPlayer.isShuffle()' : !!args.on}), dzPlayer.isShuffle()`,
    playItem: playJs,
    myPlaylists: () => MY_PLAYLISTS_JS,
};

async function handle(getWin, req) {
    const { cmd, args = {} } = req;
    if (cmd === 'search') return search(args);
    if (cmd === 'show') {
        const win = getWin();
        win.show(); win.focus();
        return true;
    }
    const build = COMMANDS[cmd];
    if (!build) throw new Error(`unknown command: ${cmd}`);
    const win = getWin();
    if (!win || win.isDestroyed()) throw new Error('player window is gone');
    const ready = await win.webContents.executeJavaScript('typeof dzPlayer !== "undefined" && !!dzPlayer.control');
    if (!ready) throw new Error('Deezer page not ready yet');
    return win.webContents.executeJavaScript(build(args));
}

function startControlServer(getWin) {
    // Safe to unlink: the single-instance lock guarantees no other player owns it.
    try { fs.unlinkSync(SOCKET); } catch { }
    const server = net.createServer(conn => {
        let buf = '';
        conn.setEncoding('utf8');
        conn.on('data', chunk => {
            buf += chunk;
            let nl;
            while ((nl = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, nl);
                buf = buf.slice(nl + 1);
                if (!line.trim()) continue;
                let req;
                try { req = JSON.parse(line); } catch { conn.write(JSON.stringify({ ok: false, error: 'invalid JSON' }) + '\n'); continue; }
                handle(getWin, req)
                    .then(data => conn.write(JSON.stringify({ ok: true, data }) + '\n'))
                    .catch(err => conn.write(JSON.stringify({ ok: false, error: err.message || String(err) }) + '\n'));
            }
        });
        conn.on('error', () => { });
    });
    // umask so the socket is never world-accessible, even briefly.
    const oldMask = process.umask(0o177);
    server.listen(SOCKET, () => process.umask(oldMask));
    server.on('error', err => console.error('control socket:', err.message));
    return server;
}

module.exports = { startControlServer, SOCKET };
