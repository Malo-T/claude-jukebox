// Per-machine settings in ~/.config/jukebox/config.json, e.g.
// { "launchers": { "deezer-desktop": "/opt/deezer/run.sh" }, "browser": "google-chrome" }.
// A launcher replaces the player's default `start` command from the service registry;
// `terminal` hosts the players that run in one (deezer-tui, default x-terminal-emulator -e);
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

// Merges `values` into the config file (an undefined value removes its key), keeping the rest and the 0600 mode.
function save(values) {
    const next = { ...load() };
    for (const [k, v] of Object.entries(values)) { if (v === undefined) delete next[k]; else next[k] = v; }
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(next, null, 4) + '\n', { mode: 0o600 });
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

// The terminal that hosts a terminal app: a command or [command, ...args], else x-terminal-emulator.
const terminal = () => [].concat(load().terminal || 'x-terminal-emulator');

module.exports = { file, load, save, launcher, browser, terminal, resolveCommand };
