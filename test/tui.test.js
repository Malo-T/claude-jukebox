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
    const state = { album: loadedAlbum, played: [] };
    server = net.createServer(conn => {
        const send = () => conn.write(JSON.stringify({
            Snapshot: { screen: 'Main', album_detail: state.album && { album_id: state.album } },
        }) + '\n');
        const tick = setInterval(send, 40);
        conn.on('close', () => clearInterval(tick));
        conn.on('error', () => { });
        readline.createInterface({ input: conn }).on('line', line => {
            const msg = JSON.parse(line);
            if (msg.GetAlbumDetail) {
                const id = msg.GetAlbumDetail.album_id;
                state.album = null;
                setTimeout(() => { state.album = id; }, 120);
            } else if (msg.PlayFromAlbum) {
                state.played.push(state.album);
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
