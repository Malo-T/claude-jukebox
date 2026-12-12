// Players jukebox does not know by name: any other MPRIS player gets transport control only
// (play, pause, seek, volume...), with no search or playlists since those need a service.
const config = require('./config');

// Browsers publish MPRIS too, so a pause could land on a YouTube tab; they are skipped unless allowed.
const BROWSERS = [
    'firefox*', 'librewolf*', 'zen*', 'chromium*', 'chrome*', 'brave*', 'vivaldi*', 'opera*', 'edge*', 'msedge*',
    'epiphany*', 'plasma-browser-integration*',
];

const toRegExp = glob => new RegExp(`^${glob.toLowerCase().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);

// `config.ignore` adds globs to the browsers; `config.allow` lifts one (e.g. "firefox*" to drive a web player).
function ignored(name, cfg = config.load()) {
    const n = name.toLowerCase();
    const matches = globs => [].concat(globs || []).some(g => toRegExp(g).test(n));
    return !matches(cfg.allow) && (matches(BROWSERS) || matches(cfg.ignore));
}

// A player known only by its bus name.
const player = bus => ({ id: bus, bus, generic: true, link: () => null, service: null });

// Some players (VLC) also publish "<name>.instance<pid>" for the same player: keep the plain name.
const duplicate = (name, names) => {
    const base = /^(.+)\.instance[_\d]+$/.exec(name)?.[1];
    return base !== undefined && names.includes(base);
};

// The generic players among the bus names on the session bus, `known` being the registered buses.
function among(names, known, cfg = config.load()) {
    if (cfg.generic === false) return [];
    return names.filter(n => !known.includes(n) && !duplicate(n, names) && !ignored(n, cfg)).map(player);
}

module.exports = { ignored, player, among, BROWSERS };
