// Per-machine settings in ~/.config/jukebox/config.json, e.g.
// { "launchers": { "deezer-desktop": "/opt/deezer/run.sh" }, "browser": "google-chrome" }.
// A launcher replaces the player's default `start` command from the service registry;
// `browser` opens the login page instead of the system default (see `zik login --open`).
const fs = require('fs');
const os = require('os');
const path = require('path');

// Computed on each call so a test can point XDG_CONFIG_HOME elsewhere.
const file = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'jukebox', 'config.json');

function load() {
    try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch (e) {
        if (e.code === 'ENOENT') return {};
        throw new Error(`${file()}: ${e.message}`);
    }
}

// The command that starts a player: the configured launcher, else its default.
const launcher = player => load().launchers?.[player.id] || player.start;

// The browser for the login page: a command or [command, ...args], else the system default.
const browser = () => {
    const b = load().browser;
    return b ? [].concat(b) : null;
};

// Absolute path of a command, or null when it is not installed.
function resolveCommand(command) {
    const dirs = command.includes('/') ? [''] : (process.env.PATH || '').split(':');
    for (const dir of dirs) {
        const file = path.join(dir, command);
        try { fs.accessSync(file, fs.constants.X_OK); if (fs.statSync(file).isFile()) return file; } catch { }
    }
    return null;
}

module.exports = { file, load, launcher, browser, resolveCommand };
