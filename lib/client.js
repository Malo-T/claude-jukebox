// Client for the player's control socket, shared by the CLI and the MCP server.
const net = require('net'),
    path = require('path');

const SOCKET = path.join(process.env.XDG_RUNTIME_DIR || '/tmp', 'claude-deezer.sock');

class PlayerOffline extends Error { }

function send(cmd, args = {}, { timeout = 5000 } = {}) {
    return new Promise((resolve, reject) => {
        const conn = net.createConnection(SOCKET);
        let buf = '';
        const timer = setTimeout(() => { conn.destroy(); reject(new Error(`no reply from player after ${timeout} ms`)); }, timeout);
        conn.setEncoding('utf8');
        conn.on('connect', () => conn.write(JSON.stringify({ cmd, args }) + '\n'));
        conn.on('data', chunk => {
            buf += chunk;
            const nl = buf.indexOf('\n');
            if (nl < 0) return;
            clearTimeout(timer);
            conn.end();
            const reply = JSON.parse(buf.slice(0, nl));
            reply.ok ? resolve(reply.data) : reject(new Error(reply.error));
        });
        conn.on('error', err => {
            clearTimeout(timer);
            reject(['ENOENT', 'ECONNREFUSED'].includes(err.code)
                ? new PlayerOffline('Deezer player is not running (start it with bin/claude-deezer)')
                : err);
        });
    });
}

module.exports = { send, PlayerOffline, SOCKET };
