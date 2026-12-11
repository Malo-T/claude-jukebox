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
const { PlayerOffline } = require('../../mpris');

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
function load(d, command, field, idKey, id) {
    const loaded = d.until(s => String(s[field]?.[idKey]) === id && s[field], `${field} ${id}`, TIMEOUT_MS, true);
    d.send({ [command]: { [idKey]: id } });
    return loaded;
}

// With shuffle on, start on a random item: the daemon would otherwise always open on the first one.
const startIndex = (d, tracks) => d.snapshot.shuffle && tracks?.length ? crypto.randomInt(tracks.length) : 0;

// No URL to hand over, so each type maps to the daemon's own commands. A track
// plays inside its album, so the album follows it; an artist's radio is a mix
// seeded from their top track.
function play({ type, id, radio }) {
    id = String(id);
    return session(async d => {
        switch (type) {
            case 'album':
                const album = await load(d, 'GetAlbumDetail', 'album_detail', 'album_id', id);
                return d.send({ PlayFromAlbum: { index: startIndex(d, album.tracks) } });
            case 'playlist':
                const playlist = await load(d, 'GetPlaylistDetail', 'playlist_detail', 'playlist_id', id);
                return d.send({ PlayFromPlaylist: { index: startIndex(d, playlist.tracks), order: [] } });
            case 'artist': {
                const artist = await load(d, 'GetArtistDetail', 'artist_detail', 'artist_id', id);
                if (radio === false) return d.send({ PlayFromArtist: { index: startIndex(d, artist.top_tracks) } });
                const [seed] = trackIds(artist.top_tracks);
                if (!seed) throw new Error(`artist ${id} has no top track to seed a mix from`);
                return d.send({ StartMix: { track_id: seed } });
            }
            case 'track': {
                const albumId = String((await catalog.track(id)).album?.id || '');
                if (!albumId) throw new Error(`track ${id} has no album`);
                const album = await load(d, 'GetAlbumDetail', 'album_detail', 'album_id', albumId);
                const index = trackIds(album.tracks).indexOf(id);
                if (index < 0) throw new Error(`track ${id} is not in album ${albumId} as deezer-tui loads it`);
                return d.send({ PlayFromAlbum: { index } });
            }
        }
    });
}

// The daemon has no loading flag for playlists: wait for a non-empty list, and
// past the timeout take what is there (a user may have none).
const myPlaylists = () => session(async d => {
    d.send('RequestPlaylists');
    const list = await d.until(s => s.playlists?.length && s.playlists, 'playlists', 8000)
        .catch(e => { if (/timed out/.test(e.message)) return d.snapshot.playlists || []; throw e; });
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

module.exports = { id: 'deezer-tui', bus: BUS, start: 'deezer-tui', install: 'https://github.com/Tatayoyoh/deezer-tui', play, myPlaylists, login, loginState, link, socketPath };
