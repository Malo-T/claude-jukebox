// The player the CLI and the MCP server drive. Playback goes through the
// transport backend of the OS (lib/backend); what it lacks (searching, playing an item by id,
// listing playlists) goes to the service and app modules under services/.
const backend = require('./backend');
const { PlayerOffline } = require('./errors');
const SERVICES = require('./services');
const config = require('./config');
const resume = require('./resume');
const seekSpec = require('./seek');
const generic = require('./generic');
const prefs = require('./prefs');
const platform = require('./platform');
const settings = require('./settings');
const path = require('path');
const { spawn } = require('child_process');

const PLAYERS = SERVICES.flatMap(service => service.players.map(p => ({ ...p, service })));
const PLAY_TYPES = ['track', 'album', 'playlist', 'artist'];

// What a player can do beyond the transport controls every MPRIS player has.
const capabilities = p => (p.generic ? ['transport'] : ['transport', 'playlists', 'play']);

function unsupported(p, what) {
    return new Error(`${what} needs a supported player (${PLAYERS.map(p => p.id).join(', ')}); ${p.id} only takes transport controls`);
}

// The registered players that run, then the other MPRIS players (browsers aside, see generic.js).
async function candidates() {
    const names = await backend.list();
    const known = PLAYERS.filter(p => names.includes(p.bus));
    return [...known, ...generic.among(names, PLAYERS.map(p => p.bus))];
}

// JUKEBOX_PLAYER forces one (an id, or any MPRIS bus name); then the one chosen with `zik player use`
// if it runs; otherwise the playing one if several run, else deezer-tui.
async function pick() {
    const forced = process.env.JUKEBOX_PLAYER;
    if (forced) return PLAYERS.find(p => p.id === forced) ?? generic.player(forced);
    const up = await candidates();
    const target = prefs.load().player;
    const chosen = target && up.find(p => p.id === target);
    if (chosen) return chosen;
    if (!up.length) {
        throw new PlayerOffline(`No player is running: start one with \`zik player start\`, or run \`zik doctor\` to see which are installed`);
    }
    if (up.length === 1) return up[0];
    for (const p of up) {
        if ((await backend.status(p.bus).catch(() => null))?.playing) return p;
    }
    return up.find(p => p.id === 'deezer-tui') ?? up[0];
}


// What the band needs in one call: the players it may show, the one chosen with `zik player use`, and whether it is hidden.
// `supported` leaves out the generic players; the `players` setting of `zik config`, when set, wins over it.
// `band` is every setting the user picked, for the band to draw with.
async function players({ supported = false } = {}) {
    const band = settings.load();
    const only = band.players ? band.players === 'supported' : supported;
    const up = (await candidates()).filter(p => !(only && p.generic));
    const { player, hidden } = prefs.load();
    return {
        hidden: hidden === true,
        target: player ?? null,
        band,
        backend: backend.name,
        helper: backend.helper ? await backend.helper().catch(() => null) : null,
        players: up.map(p => ({ id: p.id, bus: backend.address(p.bus), generic: p.generic === true })),
    };
}

// Fixes the player the band and the commands drive; 'auto' (or nothing) goes back to the automatic choice.
async function use(name) {
    if (!name || name === 'auto') { prefs.save({ player: undefined }); return null; }
    const known = PLAYERS.find(p => p.id === name) ?? (await candidates()).find(p => p.id === name);
    if (!known) {
        const up = (await candidates()).map(p => p.id);
        throw new Error(`${name} is neither a supported player nor a running MPRIS player (running: ${up.join(', ') || 'none'})`);
    }
    prefs.save({ player: known.id });
    return known.id;
}
const setHidden = hidden => prefs.save({ hidden: hidden ? true : undefined });
const target = () => prefs.load().player ?? null;

// Search needs no running player: without one, it goes to the first service.
async function service() {
    try {
        return (await pick()).service ?? SERVICES[0];
    } catch (e) {
        if (e instanceof PlayerOffline) return SERVICES[0];
        throw e;
    }
}

// Ids of the registered players running now.
async function running() {
    const up = new Set(await backend.list());
    return PLAYERS.filter(p => up.has(p.bus)).map(p => p.id);
}

// Saves the track at once, the queue saved before kept while it holds it, then the fresh queue in the background:
// a status answers without waiting for the daemon (`zik tray` also saves it at each track change).
function note(p, out) {
    try { resume.save(out); } catch { return; /* state is a convenience, never a reason to fail */ }
    if (p.queue) p.queue().then(q => q && resume.save(out, q)).catch(() => { });
}

// Every status read also notes where the listening is, so `play` can resume it later.
async function status() {
    const p = await pick();
    const s = await backend.status(p.bus);
    const { trackId, ...rest } = s;
    const out = { player: p.id, ...rest, link: p.link(s), capabilities: capabilities(p) };
    note(p, out);
    return out;
}

const RESUME_WAIT_MS = 10000;

// The daemon resets the position while it loads the audio, so a seek only sticks once the track plays;
// check where it landed and ask again if it did not.
async function seekWhenPlaying(p, track, target) {
    const deadline = Date.now() + RESUME_WAIT_MS;
    const wait = () => new Promise(r => setTimeout(r, 250));
    while (Date.now() < deadline) {
        const s = await backend.status(p.bus);
        if (s.playing && s.trackId && p.link(s)?.endsWith(`/track/${track}`)) {
            if (s.position >= target - 2) return;
            await backend.seek(p.bus, s.trackId, target);
        }
        await wait();
    }
}

// With nothing loaded, replays the last track and seeks back to where it stopped. Returns what it
// resumed, or null when there was nothing to resume.
async function resumeLast(p) {
    if (p.generic) return null;
    if ((await backend.status(p.bus)).title) return null;
    const last = resume.load();
    if (!last) return null;
    // The saved queue (a mix, a playlist) when the player takes one back, else the track inside its album.
    const restored = p.restoreQueue && resume.queueHolds(last.queue, last.track)
        && await p.restoreQueue(last.queue).then(() => true, () => false);
    if (!restored) await p.play({ type: 'track', id: last.track });
    const target = resume.seekTarget(last);
    if (target) await seekWhenPlaying(p, last.track, target);
    return last;
}

async function controlNow(action) {
    const p = await pick();
    if (action === 'play' || action === 'toggle') {
        if (await resumeLast(p)) return;
    }
    return backend.control(p.bus, action);
}

// The player `zik player start` and an offline `play` launch: JUKEBOX_PLAYER, else the one chosen with
// `zik player use`, else deezer-tui (none on Windows). A player jukebox does not register needs `launchers.<id>` in the config.
function defaultPlayer() {
    const id = process.env.JUKEBOX_PLAYER || prefs.load().player;
    if (id) return PLAYERS.find(p => p.id === id) ?? generic.player(id);
    if (platform.windows()) return null;
    return PLAYERS.find(p => p.id === 'deezer-tui') || PLAYERS[0];
}

const NO_DEFAULT = () => new PlayerOffline(`No player is running, and none is chosen to start: open one, then \`zik player use <app id>\` `
    + `and set launchers.<app id> in ${config.file()} for play to start it`);

// Launches a player detached and returns the program it started.
function launch(p, args = []) {
    const command = config.launcher(p);
    if (!command) throw new Error(`no launcher for ${p.id}: set launchers.${p.id} in ${config.file()}`);
    const file = config.resolveCommand(command);
    if (!file) throw new Error(`\`${command}\` not found: install ${p.install || p.id} or set launchers.${p.id} in ${config.file()}`);
    const [program, argv, options] = platform.spawnArgs(file, args);
    spawn(program, argv, { ...options, detached: true, stdio: 'ignore' }).unref();
    // The daemon has no tray icon of its own: a detached `zik tray` follows it (a second one exits at once).
    if (p.id === 'deezer-tui') spawn(process.execPath, [path.join(__dirname, '..', 'bin', 'zik'), 'tray'], { detached: true, stdio: 'ignore' }).unref();
    return file;
}

const START_WAIT_MS = 15000;

async function startDefault() {
    const p = defaultPlayer();
    if (!p) throw NO_DEFAULT();
    launch(p);
    const deadline = Date.now() + START_WAIT_MS;
    while (Date.now() < deadline) {
        if ((await backend.list()).includes(p.bus)) return p;
        await new Promise(r => setTimeout(r, 300));
    }
    throw new PlayerOffline(`${p.id} was started but is not running after ${START_WAIT_MS / 1000} s`);
}

// `play` with no player running starts the default one first, then plays.
async function control(action) {
    try {
        return await controlNow(action);
    } catch (e) {
        if (action !== 'play' || !(e instanceof PlayerOffline)) throw e;
        await startDefault();
        return controlNow(action);
    }
}
const raise = async () => backend.raise((await pick()).bus);
// Asks the active player to exit over MPRIS; returns its id.
const quit = async () => {
    const p = await pick();
    await status().catch(() => null); // note where it stopped before the player goes
    await backend.quit(p.bus);
    return p.id;
};
// Moves within the current track: `spec` is seconds, m:ss, or +/- seconds from now. Returns the new position.
async function seek(spec) {
    const p = await pick();
    const s = await backend.status(p.bus);
    if (!s.title) throw new Error('Nothing loaded: there is no track to move in.');
    const target = seekSpec.parse(spec, s.position, s.duration);
    await backend.seek(p.bus, s.trackId, target);
    return target;
}
const setVolume = async volume => backend.setVolume((await pick()).bus, volume);
const setShuffle = async on => backend.setShuffle((await pick()).bus, on);
const myPlaylists = async () => {
    if (platform.windows()) throw platform.notOnWindows('Listing playlists');
    const p = await pick();
    if (p.generic) throw unsupported(p, 'Listing playlists');
    return p.myPlaylists();
};
const search = async args => {
    if (platform.windows()) throw platform.notOnWindows('Search');
    return (await service()).search(args);
};

async function play({ type, id, radio }) {
    if (platform.windows()) throw platform.notOnWindows('Playing an item by id');
    if (!PLAY_TYPES.includes(type)) throw new Error(`type must be one of ${PLAY_TYPES.join(', ')}`);
    const p = await pick();
    if (p.generic) throw unsupported(p, 'Playing an item by id');
    if (!p.service.isId(String(id))) throw new Error(`id is not a ${p.service.name} id`);
    return p.play({ type, id: String(id), radio });
}

// Logs a player in with an ARL. Needs no running MPRIS player: the app is the one that gets the token.
async function login(id, arl, options) {
    if (platform.windows()) throw platform.notOnWindows('Logging a player in');
    const p = PLAYERS.find(p => p.id === id);
    if (!p) throw new Error(`player must be one of ${PLAYERS.map(p => p.id).join(', ')}`);
    return p.login(arl, options);
}

// { loggedIn: true | false | null (cannot tell), user } for a running player, or null when it is not reachable.
async function loginState(id) {
    const p = PLAYERS.find(p => p.id === id);
    try { return p?.loginState ? await p.loginState() : { loggedIn: null, user: null }; } catch { return null; }
}

module.exports = {
    login,
    loginState,
    status, control, seek, raise, quit, setVolume, setShuffle, play, myPlaylists, search,
    PLAYERS, running, capabilities, players, use, setHidden, target, defaultPlayer, NO_DEFAULT, launch, PlayerOffline,
};
