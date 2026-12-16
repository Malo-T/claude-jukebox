// What differs between the OSes outside the backend: where files go, how to find and start a program.
// JUKEBOX_PLATFORM=win32 tries the Windows path on Linux (tests, fake helper).
const fs = require('fs');
const os = require('os');
const path = require('path');

const name = () => process.env.JUKEBOX_PLATFORM || process.platform;
const windows = () => name() === 'win32';

// Computed on each call so a test can point XDG_* or APPDATA/LOCALAPPDATA elsewhere.
const configDir = () => windows()
    ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'jukebox')
    : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'jukebox');
const stateDir = () => windows()
    ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'jukebox')
    : path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'jukebox');

// What Windows does not have yet: the Deezer services, login, tray, resume (work/plan-windows.md, v1).
const notOnWindows = what => new Error(`${what} is not available on Windows yet: jukebox only drives the transport of a player there`);

// Absolute path of a command, or null when it is not installed. On Windows, `PATH` splits on `;`
// and a bare name also tries the extensions of `PATHEXT` (spotify → Spotify.exe, zik → zik.cmd).
function resolveCommand(command) {
    const win = windows();
    const dirs = /[\\/]/.test(command) ? [''] : (process.env.PATH || '').split(win ? ';' : ':').filter(Boolean);
    const exts = win && !path.extname(command) ? ['', ...(process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';')] : [''];
    for (const dir of dirs) {
        for (const ext of exts) {
            const file = path.join(dir, command + ext);
            try { fs.accessSync(file, fs.constants.X_OK); if (fs.statSync(file).isFile()) return file; } catch { }
        }
    }
    return null;
}

// [file, args, options] for spawn. Node refuses a .cmd or .bat without a shell (CVE-2024-27980): those go
// through cmd.exe, each word quoted, the way cross-spawn does it.
function spawnArgs(file, args = []) {
    if (!windows() || !/\.(cmd|bat)$/i.test(file)) return [file, args, {}];
    const quote = a => `"${String(a).replace(/"/g, '""')}"`;
    const line = [file, ...args].map(quote).join(' ');
    return [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], { windowsVerbatimArguments: true }];
}

module.exports = { name, windows, configDir, stateDir, notOnWindows, resolveCommand, spawnArgs };
