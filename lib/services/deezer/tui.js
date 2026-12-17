// deezer-tui (github.com/Tatayoyoh/deezer-tui). Its MPRIS server covers
// playback but OpenUri is a no-op and it has no Playlists interface, so
// playing an item and listing playlists go through the daemon's socket:
// one JSON command per line in, one {"Snapshot": {...}} per line out.
const crypto = require('crypto');
const net = require('net');
const os = require('os');
const path = require('path');
const readline = require('readline');

const catalog = require('./catalog');
const { PlayerOffline } = require('../../errors');

const BUS = 'deezer_tui';
const TIMEOUT_MS = 15000;

function socketPath() {
    if (process.env.DEEZER_TUI_SOCKET) return process.env.DEEZER_TUI_SOCKET;
    const config = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
    return path.join(config, 'deezer-tui', 'daemon.sock');
}

class Daemon {
    static open() {
        return new Promise((resolve, reject) => {
            const sock = net.createConnection(socketPath());
            sock.once('connect', () => resolve(new Daemon(sock)));
            sock.once('error', e => reject(['ENOENT', 'ECONNREFUSED'].includes(e.code)
                ? new PlayerOffline('deezer-tui is not running (start it with deezer-tui)')
                : e));
        });
    }

    constructor(sock) {
        this.sock = sock;
        this.snapshot = null;
        this.waiters = new Set();
        readline.createInterface({ input: sock }).on('line', line => this.receive(line));
        sock.on('error', e => this.fail(e));
        sock.on('close', () => this.fail(new Error('deezer-tui closed the connection')));
    }

    receive(line) {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        if (msg.Error) return this.fail(new Error(`deezer-tui: ${msg.Error}`));
        if (!msg.Snapshot) return;
        this.snapshot = msg.Snapshot;
        for (const w of this.waiters) w.check();
    }

    fail(e) {
        for (const w of this.waiters) w.reject(e);
    }

    send(cmd) {
        this.sock.write(JSON.stringify(cmd) + '\n');
    }

    // Resolves with pick(snapshot) once it is truthy, on the current snapshot or a later one.
    // `fresh` skips the current one, which may predate a command just sent.
    until(pick, what, ms = TIMEOUT_MS, fresh = false) {
        return new Promise((resolve, reject) => {
            const w = {
                check: () => {
                    const v = this.snapshot && pick(this.snapshot);
                    if (v) done(resolve, v);
                },
                reject: e => done(reject, e),
            };
            const timer = setTimeout(() => done(reject, new Error(`deezer-tui: timed out waiting for ${what}`)), ms);
            const done = (settle, v) => { clearTimeout(timer); this.waiters.delete(w); settle(v); };
            this.waiters.add(w);
            if (!fresh) w.check();
        });
    }

    close() {
        this.sock.removeAllListeners('close');
        return new Promise(r => this.sock.end(r));
    }
}

async function session(fn) {
    const d = await Daemon.open();
    try {
        const s = await d.until(s => s, 'the first snapshot');
        if (s.screen === 'Login') throw new Error('deezer-tui is not logged in: open it and log in first');
        return await fn(d);
    } finally {
        await d.close();
    }
}

const trackIds = tracks => (tracks || []).map(t => String(t.SNG_ID));

// Loads a detail page in the daemon and waits until it holds the requested id.
// The daemon keeps the last page loaded, so only a snapshot sent after the command counts.
// A failed load leaves the page empty and the loading flag down: fail then with the daemon's message.
function load(d, command, field, idKey, id) {
    let started = false;
    const loaded = d.until(s => {
        if (String(s[field]?.[idKey]) === id) return { page: s[field] };
        if (s[`${field}_loading`]) started = true;
        else if (started) return { error: s.status_msg || `could not load ${field} ${id}` };
    }, `${field} ${id}`, TIMEOUT_MS, true).then(r => {
        if (r.error) throw new Error(`deezer-tui: ${r.error}. ${RESTART}`);
        return r.page;
    });
    d.send({ [command]: { [idKey]: id } });
    return loaded;
}

// deezer-tui never renews its gateway token: hours after its login, every album, artist, mix and playlist list call
// fails and it shows pages with no tracks instead of an error. Only playlist pages it cached keep working.
const RESTART = 'Its Deezer session has most likely expired: restart deezer-tui (zik player quit, then zik player start) and try again.';
const noTracks = what => new Error(`deezer-tui loaded ${what} without any track. ${RESTART}`);

// With shuffle on, start on a random item: the daemon would otherwise always open on the first one.
const startIndex = (d, tracks) => d.snapshot.shuffle && tracks?.length ? crypto.randomInt(tracks.length) : 0;

// No URL to hand over, so each type maps to the daemon's own commands. A track
// plays inside its album, so the album follows it; an artist's radio is a mix
// seeded from their top track, a track's radio a mix seeded from it.
function play({ type, id, radio }) {
    id = String(id);
    return session(async d => {
        switch (type) {
            case 'album': {
                const album = await load(d, 'GetAlbumDetail', 'album_detail', 'album_id', id);
                if (!album.tracks?.length) throw noTracks(`album ${id}`);
                return d.send({ PlayFromAlbum: { index: startIndex(d, album.tracks) } });
            }
            case 'playlist': {
                const playlist = await load(d, 'GetPlaylistDetail', 'playlist_detail', 'playlist_id', id);
                if (!playlist.tracks?.length) throw new Error(`playlist ${id} is empty`);
                return d.send({ PlayFromPlaylist: { index: startIndex(d, playlist.tracks), order: [] } });
            }
            case 'artist': {
                const artist = await load(d, 'GetArtistDetail', 'artist_detail', 'artist_id', id);
                const [seed] = trackIds(artist.top_tracks);
                if (!seed) throw noTracks(`artist ${id}`);
                if (radio === false) return d.send({ PlayFromArtist: { index: startIndex(d, artist.top_tracks) } });
                return d.send({ StartMix: { track_id: seed } });
            }
            case 'track': {
                if (radio) return d.send({ StartMix: { track_id: id } });
                const albumId = String((await catalog.track(id)).album?.id || '');
                if (!albumId) throw new Error(`track ${id} has no album`);
                const album = await load(d, 'GetAlbumDetail', 'album_detail', 'album_id', albumId);
                if (!album.tracks?.length) throw noTracks(`album ${albumId}, which holds track ${id},`);
                const index = trackIds(album.tracks).indexOf(id);
                if (index < 0) throw new Error(`track ${id} is not in album ${albumId} as deezer-tui loads it`);
                return d.send({ PlayFromAlbum: { index } });
            }
        }
    });
}

// The queue as the daemon plays it (a mix, a playlist, an album...), kept to resume it after a restart: the daemon
// does not say where a queue came from, and a mix asked again comes back different. At most QUEUE_MAX tracks
// around the current one; each without its TRACK_TOKEN, which expires: the daemon fetches a fresh one when it is absent.
const QUEUE_MAX = 300;
const QUEUE_KEYS = ['SNG_ID', 'SNG_TITLE', 'ART_NAME', 'ART_ID', 'ALB_TITLE', 'ALB_ID', 'ALB_PICTURE', 'DURATION', 'EPISODE_DIRECT_STREAM_URL'];
const slim = t => Object.fromEntries(QUEUE_KEYS.filter(k => t[k] !== undefined && t[k] !== null).map(k => [k, t[k]]));

// A queue started from a playlist holds the tracks of the playlist page still loaded in the daemon (PlayFromPlaylist
// plays that page): then the playlist is its source, `sorted` when the page was sorted on screen.
function playlistSource(tracks, detail) {
    const ids = trackIds(tracks);
    const own = trackIds(detail?.tracks);
    if (!own.length || own.length !== ids.length || [...own].sort().join() !== [...ids].sort().join()) return null;
    return { type: 'playlist', id: String(detail.playlist_id), title: detail.title, sorted: own.join() !== ids.join() };
}

function queue() {
    return session(async d => {
        const { queue: tracks = [], queue_index: index = 0, playlist_detail: detail } = d.snapshot;
        if (!tracks.length || index >= tracks.length) return null;
        const start = Math.max(0, Math.min(index - Math.floor(QUEUE_MAX / 3), tracks.length - QUEUE_MAX));
        const saved = { tracks: tracks.slice(start, start + QUEUE_MAX).map(slim), index: index - start };
        const source = playlistSource(tracks, detail);
        // A sorted order is only known in full when the whole queue was kept.
        if (source) saved.source = { ...source, sorted: source.sorted && tracks.length <= QUEUE_MAX };
        return saved;
    });
}

// The display order PlayFromPlaylist takes: the saved queue's tracks as indices of the playlist as it is now.
// Empty, the playlist's own order, when it changed since: the daemon only takes a full permutation.
function sortedOrder(saved, now) {
    const at = new Map(trackIds(now).map((id, i) => [id, i]));
    const order = trackIds(saved).map(id => at.get(id));
    return order.length === now.length && order.every(i => i !== undefined) && new Set(order).size === order.length ? order : [];
}

// Plays the saved track inside its playlist, reloaded, so the whole playlist and its later changes come back.
async function resumePlaylist(d, { source, tracks, index }) {
    const detail = await load(d, 'GetPlaylistDetail', 'playlist_detail', 'playlist_id', source.id);
    const at = trackIds(detail.tracks).indexOf(String(tracks[index].SNG_ID));
    if (at < 0) throw new Error(`track ${tracks[index].SNG_ID} is no longer in playlist ${source.id}`);
    d.send({ PlayFromPlaylist: { index: at, order: source.sorted ? sortedOrder(tracks, detail.tracks) : [] } });
}

// Appends the saved tracks to the daemon's queue (empty after a restart), then plays the saved one.
async function refill(d, { tracks, index }) {
    const offset = d.snapshot.queue?.length ?? 0;
    const filled = d.until(s => (s.queue?.length ?? 0) >= offset + tracks.length, 'the queue to fill', TIMEOUT_MS, true);
    for (const track of tracks) d.send({ AddToQueue: { track } });
    await filled;
    d.send({ PlayFromQueue: { index: offset + index } });
}

// A queue from a playlist resumes as that playlist; any other one (a mix, a radio), or a playlist that lost the
// track, as the saved tracks.
function restoreQueue(saved) {
    return session(async d => {
        if (saved.source?.type === 'playlist') {
            try { return await resumePlaylist(d, saved); } catch { /* fall back to the saved tracks */ }
        }
        return refill(d, saved);
    });
}

// The daemon has no loading flag for playlists: wait for a non-empty list, and
// past the timeout take what is there (a user may have none). A failed load only
// shows in status_msg, behind a translated prefix; the API's error code is not translated.
const EXPIRED = /VALID_TOKEN_REQUIRED/;
const myPlaylists = () => session(async d => {
    d.send('RequestPlaylists');
    const list = await d.until(s => s.playlists?.length ? s.playlists : EXPIRED.test(s.status_msg) && 'expired', 'playlists', 8000)
        .catch(e => { if (/timed out/.test(e.message)) return d.snapshot.playlists || []; throw e; });
    if (list === 'expired') throw new Error(`deezer-tui could not list your playlists (${d.snapshot.status_msg}). ${RESTART}`);
    return list.map(p => ({ id: String(p.PLAYLIST_ID), title: p.TITLE, tracks: p.NB_SONG, owner: p.PARENT_USERNAME }));
});

// Whether the daemon holds a session: its first snapshot is on the Main screen, or on the login one.
async function loginState() {
    const d = await Daemon.open();
    try {
        const s = await d.until(s => s, 'the first snapshot');
        return s.screen === 'Main' ? { loggedIn: true, user: s.user_name || null } : { loggedIn: false, user: null };
    } finally {
        await d.close();
    }
}

// Logs the daemon in with an ARL. The daemon saves it in its own config, so nothing is stored here.
// A Family administrator's ARL stops on a profile picker: chooseProfile([{ id, name }]) returns the id to use.
async function login(arl, { chooseProfile } = {}) {
    const d = await Daemon.open();
    try {
        await d.until(s => s, 'the first snapshot');
        const started = () => d.until(s => s.login_loading, 'the login to start', 3000, true).catch(() => { });
        const failure = s => new Error(`deezer-tui: ${s.login_error}`);

        d.send({ Login: { arl } });
        await started();
        let s = await d.until(s => !s.login_loading && (s.screen === 'Main' || s.login_error || s.family_profiles?.length) && s, 'the login');
        if (s.login_error) throw failure(s);
        if (s.screen !== 'Main') {
            const profiles = s.family_profiles.map(p => ({ id: String(p.USER_ID), name: p.BLOG_NAME }));
            if (!chooseProfile) throw new Error('this account has several profiles: choose one');
            const id = await chooseProfile(profiles);
            if (!profiles.some(p => p.id === String(id))) throw new Error(`profile ${id} is not one of this account's`);
            d.send({ SelectFamilyProfile: { profile_id: Number(id) } });
            await started();
            s = await d.until(s => !s.login_loading && (s.screen === 'Main' || s.login_error) && s, 'the profile login');
            if (s.login_error) throw failure(s);
        }
        return { user: s.user_name || null };
    } finally {
        await d.close();
    }
}

// MPRIS metadata carries no xesam:url, but the track id is in mpris:trackid.
function link(s) {
    const m = /\/track\/(\d+)$/.exec(s.trackId || '');
    return m ? `https://www.deezer.com/track/${m[1]}` : null;
}

module.exports = { id: 'deezer-tui', bus: BUS, start: 'deezer-tui', install: 'https://github.com/Tatayoyoh/deezer-tui', play, queue, restoreQueue, myPlaylists, login, loginState, link, socketPath };
