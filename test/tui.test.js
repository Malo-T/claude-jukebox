// Plays an item through lib/services/deezer/tui.js against a fake daemon on a unix socket.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const readline = require('readline');

let dir, server, daemon;

// Mimics the daemon: it keeps the last album page loaded, clears it when a new
// GetAlbumDetail arrives, and only plays from an album page that is loaded.
function startDaemon(sock, loadedAlbum) {
    const state = {
        album: loadedAlbum, played: [], queue: [], queueIndex: 0, fromQueue: [], playlists: {}, playlist: null, fromPlaylist: [],
        albumTracks: {}, artists: {}, artist: null, myPlaylists: [], listFails: false, mixes: [], fromArtist: [], failing: false, albumLoading: false, statusMsg: null,
    };
    // An album holds one track unless a test says otherwise; an expired session yields none.
    const albumPage = id => ({ album_id: id, tracks: (state.albumTracks[id] || [id + '1']).map(t => ({ SNG_ID: t })) });
    server = net.createServer(conn => {
        const send = () => conn.write(JSON.stringify({
            Snapshot: {
                screen: 'Main', album_detail: state.album && albumPage(state.album), album_detail_loading: state.albumLoading, status_msg: state.statusMsg,
                artist_detail: state.artist, playlists: state.myPlaylists, queue: state.queue, queue_index: state.queueIndex, playlist_detail: state.playlist,
            },
        }) + '\n');
        const tick = setInterval(send, 40);
        conn.on('close', () => clearInterval(tick));
        conn.on('error', () => { });
        readline.createInterface({ input: conn }).on('line', line => {
            const msg = JSON.parse(line);
            if (msg === 'RequestPlaylists') {
                setTimeout(() => {
                    if (state.listFails) state.statusMsg = 'Erreur des playlists: API error: {"VALID_TOKEN_REQUIRED":"Invalid CSRF token"}';
                    else state.myPlaylists = [{ PLAYLIST_ID: 11842250801, TITLE: 'Salsa selection', NB_SONG: 210 }];
                }, 60);
            } else if (msg.GetAlbumDetail) {
                const id = msg.GetAlbumDetail.album_id;
                state.album = null;
                state.albumLoading = true;
                setTimeout(() => {
                    state.albumLoading = false;
                    if (state.failing) state.statusMsg = 'Album error: Invalid CSRF token';
                    else state.album = id;
                }, 120);
            } else if (msg.GetArtistDetail) {
                const id = msg.GetArtistDetail.artist_id;
                state.artist = null;
                setTimeout(() => { state.artist = { artist_id: id, top_tracks: (state.artists[id] || []).map(t => ({ SNG_ID: t })) }; }, 60);
            } else if (msg.StartMix) {
                state.mixes.push(msg.StartMix.track_id);
            } else if (msg.PlayFromArtist) {
                state.fromArtist.push(msg.PlayFromArtist.index);
            } else if (msg.PlayFromAlbum) {
                state.played.push(state.album);
            } else if (msg.GetPlaylistDetail) {
                const id = msg.GetPlaylistDetail.playlist_id;
                state.playlist = null;
                setTimeout(() => { state.playlist = { playlist_id: id, title: 'Inspired by', tracks: state.playlists[id] }; }, 60);
            } else if (msg.PlayFromPlaylist) {
                state.fromPlaylist.push(msg.PlayFromPlaylist);
            } else if (msg.AddToQueue) {
                state.queue.push(msg.AddToQueue.track);
            } else if (msg.PlayFromQueue) {
                state.queueIndex = msg.PlayFromQueue.index;
                state.fromQueue.push(msg.PlayFromQueue.index);
            }
        });
        send();
    });
    return new Promise(resolve => server.listen(sock, () => resolve(state)));
}

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-tui-'));
    process.env.DEEZER_TUI_SOCKET = path.join(dir, 'daemon.sock');
});

afterEach(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
});

test('replaying the album the daemon already holds still plays it', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, '302127');
    await require('../lib/services/deezer/tui').play({ type: 'album', id: '302127' });
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(daemon.played, ['302127']);
});

test('playing another album waits for its page', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, '302127');
    await require('../lib/services/deezer/tui').play({ type: 'album', id: '6575789' });
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(daemon.played, ['6575789']);
});

const track = id => ({ SNG_ID: id, SNG_TITLE: `t${id}`, ART_NAME: 'a', TRACK_TOKEN: 'expires', MD5_ORIGIN: 'x', FALLBACK: null });

test('the queue is read without the expiring tokens, the current track marked', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.queue = ['1', '2', '3'].map(track);
    daemon.queueIndex = 1;
    const q = await require('../lib/services/deezer/tui').queue();
    assert.equal(q.index, 1);
    assert.deepEqual(q.tracks[1], { SNG_ID: '2', SNG_TITLE: 't2', ART_NAME: 'a' });
});

test('a long queue keeps a window around the current track', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.queue = Array.from({ length: 1000 }, (_, i) => track(String(i)));
    daemon.queueIndex = 600;
    const q = await require('../lib/services/deezer/tui').queue();
    assert.equal(q.tracks.length, 300);
    assert.equal(q.tracks[q.index].SNG_ID, '600');
});

test('restoring appends the saved tracks after what the daemon holds, then plays the saved one', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.queue = [track('old')];
    await require('../lib/services/deezer/tui').restoreQueue({ tracks: ['1', '2', '3'].map(id => ({ SNG_ID: id, SNG_TITLE: 't', ART_NAME: 'a' })), index: 2 });
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(daemon.queue.map(t => t.SNG_ID), ['old', '1', '2', '3']);
    assert.deepEqual(daemon.fromQueue, [3]);
});

const ids = list => list.map(track);
const tui = () => require('../lib/services/deezer/tui');

test('a queue holding the loaded playlist page names that playlist as its source', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.queue = ids(['1', '2', '3']);
    daemon.playlist = { playlist_id: 77, title: 'Inspired by', tracks: ids(['1', '2', '3']) };
    assert.deepEqual((await tui().queue()).source, { type: 'playlist', id: '77', title: 'Inspired by', sorted: false });
    daemon.queue = ids(['3', '1', '2']);
    assert.equal((await tui().queue()).source.sorted, true);
    // A mix, or a playlist page opened since: no source.
    daemon.queue = ids(['1', '2', '9']);
    assert.equal((await tui().queue()).source, undefined);
});

const saved = (list, index, sorted = false) => ({ tracks: list.map(id => ({ SNG_ID: id, SNG_TITLE: 't', ART_NAME: 'a' })), index, source: { type: 'playlist', id: '77', title: 'Inspired by', sorted } });

test('a playlist resumes as the playlist, reloaded, on the saved track even if tracks were added since', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.playlists['77'] = ids(['new', '1', '2', '3']);
    await tui().restoreQueue(saved(['1', '2', '3'], 1));
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(daemon.fromPlaylist, [{ index: 2, order: [] }]);
    assert.deepEqual(daemon.queue, []);
});

test('a sorted playlist keeps its order while the playlist is unchanged, else takes its own order', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.playlists['77'] = ids(['1', '2', '3']);
    await tui().restoreQueue(saved(['3', '1', '2'], 0, true));
    await new Promise(r => setTimeout(r, 100));
    daemon.playlists['77'] = ids(['1', '2', '3', '4']);
    await tui().restoreQueue(saved(['3', '1', '2'], 0, true));
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(daemon.fromPlaylist, [{ index: 2, order: [2, 0, 1] }, { index: 2, order: [] }]);
});

test('a playlist that lost the track resumes from the saved tracks', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.playlists['77'] = ids(['1', '3']);
    await tui().restoreQueue(saved(['1', '2', '3'], 1));
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(daemon.fromPlaylist, []);
    assert.deepEqual(daemon.queue.map(t => t.SNG_ID), ['1', '2', '3']);
    assert.deepEqual(daemon.fromQueue, [1]);
});

const settled = () => new Promise(r => setTimeout(r, 100));

test('an album page loaded without its tracks says to restart deezer-tui instead of playing nothing', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.albumTracks['89510472'] = [];
    await assert.rejects(tui().play({ type: 'album', id: '89510472' }), /album 89510472 without any track.*restart deezer-tui/);
    assert.deepEqual(daemon.played, []);
});

test('a page the daemon fails to load fails at once with its message', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.failing = true;
    const start = Date.now();
    await assert.rejects(tui().play({ type: 'album', id: '302127' }), /Invalid CSRF token.*restart deezer-tui/);
    assert.ok(Date.now() - start < 2000, 'no wait for the timeout');
});

test("an artist's mix starts from their top track, their top tracks play with radio false", async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.artists['210977'] = ['644296792', '675343172'];
    await tui().play({ type: 'artist', id: '210977' });
    await tui().play({ type: 'artist', id: '210977', radio: false });
    await settled();
    assert.deepEqual(daemon.mixes, ['644296792']);
    assert.deepEqual(daemon.fromArtist, [0]);
});

test('an artist without top tracks fails, mix or not', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    for (const radio of [true, false]) {
        await assert.rejects(tui().play({ type: 'artist', id: '210977', radio }), /artist 210977 without any track/);
    }
    assert.deepEqual([daemon.mixes, daemon.fromArtist], [[], []]);
});

test('a track with radio starts a mix from it, without loading its album', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    await tui().play({ type: 'track', id: '644296792', radio: true });
    await settled();
    assert.deepEqual(daemon.mixes, ['644296792']);
    assert.deepEqual(daemon.played, []);
});

test('playlists are listed once the daemon has them', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    assert.deepEqual(await tui().myPlaylists(), [{ id: '11842250801', title: 'Salsa selection', tracks: 210, owner: undefined }]);
});

test('an expired session fails the playlist list instead of returning none', async () => {
    daemon = await startDaemon(process.env.DEEZER_TUI_SOCKET, null);
    daemon.listFails = true;
    const start = Date.now();
    await assert.rejects(tui().myPlaylists(), /could not list your playlists.*VALID_TOKEN_REQUIRED.*restart deezer-tui/);
    assert.ok(Date.now() - start < 2000, 'no wait for the timeout');
});
