// The player the CLI and the MCP server drive. Playback goes through the
// generic MPRIS client; what MPRIS lacks (searching, playing an item by id,
// listing playlists) goes to the service and app modules under services/.
const mpris = require('./mpris');
const SERVICES = require('./services');
const config = require('./config');
const resume = require('./resume');
const seekSpec = require('./seek');
const generic = require('./generic');

const PLAYERS = SERVICES.flatMap(service => service.players.map(p => ({ ...p, service })));
const PLAY_TYPES = ['track', 'album', 'playlist', 'artist'];

// What a player can do beyond the transport controls every MPRIS player has.
const capabilities = p => (p.generic ? ['transport'] : ['transport', 'playlists', 'play']);

function unsupported(p, what) {
    return new Error(`${what} needs a supported player (${PLAYERS.map(p => p.id).join(', ')}); ${p.id} only takes transport controls`);
}

// The registered players that run, then the other MPRIS players (browsers aside, see generic.js).
async function candidates() {
    const names = await mpris.list();
    const known = PLAYERS.filter(p => names.includes(p.bus));
    return [...known, ...generic.among(names, PLAYERS.map(p => p.bus))];
}

// JUKEBOX_PLAYER forces one (an id, or any MPRIS bus name); otherwise the one that is running,
// the playing one if several are, else deezer-tui.
async function pick() {
    const forced = process.env.JUKEBOX_PLAYER;
    if (forced) return PLAYERS.find(p => p.id === forced) ?? generic.player(forced);
    const up = await candidates();
    if (!up.length) {
        throw new mpris.PlayerOffline(`No player is running: start one with \`zik start\`, or run \`zik doctor\` to see which are installed`);
    }
    if (up.length === 1) return up[0];
    for (const p of up) {
        if ((await mpris.status(p.bus).catch(() => null))?.playing) return p;
    }
    return up.find(p => p.id === 'deezer-tui') ?? up[0];
}


// Search needs no running player: without one, it goes to the first service.
async function service() {
    try {
        return (await pick()).service ?? SERVICES[0];
    } catch (e) {
        if (e instanceof mpris.PlayerOffline) return SERVICES[0];
        throw e;
    }
}

// Ids of the players currently on the session bus.
async function running() {
    const up = new Set(await mpris.running(PLAYERS.map(p => p.bus)));
    return PLAYERS.filter(p => up.has(p.bus)).map(p => p.id);
}

// Every status read also notes where the listening is, so `play` can resume it later.
async function status() {
    const p = await pick();
    const s = await mpris.status(p.bus);
    const { trackId, ...rest } = s;
    const out = { player: p.id, ...rest, link: p.link(s), capabilities: capabilities(p) };
    try { resume.save(out); } catch { /* state is a convenience, never a reason to fail */ }
    return out;
}

const RESUME_WAIT_MS = 10000;

// The daemon resets the position while it loads the audio, so a seek only sticks once the track plays;
// check where it landed and ask again if it did not.
async function seekWhenPlaying(p, track, target) {
    const deadline = Date.now() + RESUME_WAIT_MS;
    const wait = () => new Promise(r => setTimeout(r, 250));
    while (Date.now() < deadline) {
        const s = await mpris.status(p.bus);
        if (s.playing && s.trackId && p.link(s)?.endsWith(`/track/${track}`)) {
            if (s.position >= target - 2) return;
            await mpris.seek(p.bus, s.trackId, target);
        }
        await wait();
    }
}

// With nothing loaded, replays the last track and seeks back to where it stopped. Returns what it
// resumed, or null when there was nothing to resume.
async function resumeLast(p) {
    if (p.generic) return null;
    if ((await mpris.status(p.bus)).title) return null;
    const last = resume.load();
    if (!last) return null;
    await p.play({ type: 'track', id: last.track });
    const target = resume.seekTarget(last);
    if (target) await seekWhenPlaying(p, last.track, target);
    return last;
}

async function control(action) {
    const p = await pick();
    if (action === 'play' || action === 'toggle') {
        if (await resumeLast(p)) return;
    }
    return mpris.control(p.bus, action);
}
const raise = async () => mpris.raise((await pick()).bus);
// Asks the active player to exit over MPRIS; returns its id.
const quit = async () => {
    const p = await pick();
    await status().catch(() => null); // note where it stopped before the player goes
    await mpris.quit(p.bus);
    return p.id;
};
// Moves within the current track: `spec` is seconds, m:ss, or +/- seconds from now. Returns the new position.
async function seek(spec) {
    const p = await pick();
    const s = await mpris.status(p.bus);
    if (!s.title || !s.trackId) throw new Error('Nothing loaded: there is no track to move in.');
    const target = seekSpec.parse(spec, s.position, s.duration);
    await mpris.seek(p.bus, s.trackId, target);
    return target;
}
const setVolume = async volume => mpris.setVolume((await pick()).bus, volume);
const setShuffle = async on => mpris.setShuffle((await pick()).bus, on);
const myPlaylists = async () => {
    const p = await pick();
    if (p.generic) throw unsupported(p, 'Listing playlists');
    return p.myPlaylists();
};
const search = async args => (await service()).search(args);

async function play({ type, id, radio }) {
    if (!PLAY_TYPES.includes(type)) throw new Error(`type must be one of ${PLAY_TYPES.join(', ')}`);
    const p = await pick();
    if (p.generic) throw unsupported(p, 'Playing an item by id');
    if (!p.service.isId(String(id))) throw new Error(`id is not a ${p.service.name} id`);
    return p.play({ type, id: String(id), radio });
}

// Logs a player in with an ARL. Needs no running MPRIS player: the app is the one that gets the token.
async function login(id, arl, options) {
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
    PLAYERS, running, capabilities, PlayerOffline: mpris.PlayerOffline,
};
