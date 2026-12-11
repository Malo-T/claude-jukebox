// The player the CLI and the MCP server drive. Playback goes through the
// generic MPRIS client; what MPRIS lacks (searching, playing an item by id,
// listing playlists) goes to the service and app modules under services/.
const mpris = require('./mpris');
const SERVICES = require('./services');
const config = require('./config');

const PLAYERS = SERVICES.flatMap(service => service.players.map(p => ({ ...p, service })));
const PLAY_TYPES = ['track', 'album', 'playlist', 'artist'];

// JUKEBOX_PLAYER forces one; otherwise the one that is running, the playing one if several are, else deezer-tui.
async function pick() {
    const forced = process.env.JUKEBOX_PLAYER;
    if (forced) {
        const p = PLAYERS.find(p => p.id === forced);
        if (!p) throw new Error(`JUKEBOX_PLAYER must be one of ${PLAYERS.map(p => p.id).join(', ')}`);
        return p;
    }
    const up = new Set(await mpris.running(PLAYERS.map(p => p.bus)));
    const candidates = PLAYERS.filter(p => up.has(p.bus));
    if (!candidates.length) {
        throw new mpris.PlayerOffline(`No player is running: start one with \`zik start\`, or run \`zik doctor\` to see which are installed`);
    }
    if (candidates.length === 1) return candidates[0];
    for (const p of candidates) {
        if ((await mpris.status(p.bus).catch(() => null))?.playing) return p;
    }
    return candidates.find(p => p.id === 'deezer-tui') ?? candidates[0];
}

// Search needs no running player: without one, it goes to the first service.
async function service() {
    try {
        return (await pick()).service;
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

async function status() {
    const p = await pick();
    const s = await mpris.status(p.bus);
    const { trackId, ...rest } = s;
    return { player: p.id, ...rest, link: p.link(s) };
}

const control = async action => mpris.control((await pick()).bus, action);
const raise = async () => mpris.raise((await pick()).bus);
// Asks the active player to exit over MPRIS; returns its id.
const quit = async () => {
    const p = await pick();
    await mpris.quit(p.bus);
    return p.id;
};
const setVolume = async volume => mpris.setVolume((await pick()).bus, volume);
const setShuffle = async on => mpris.setShuffle((await pick()).bus, on);
const myPlaylists = async () => (await pick()).myPlaylists();
const search = async args => (await service()).search(args);

async function play({ type, id, radio }) {
    if (!PLAY_TYPES.includes(type)) throw new Error(`type must be one of ${PLAY_TYPES.join(', ')}`);
    const p = await pick();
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
    status, control, raise, quit, setVolume, setShuffle, play, myPlaylists, search,
    PLAYERS, running, PlayerOffline: mpris.PlayerOffline,
};
