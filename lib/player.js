// The player the CLI and the MCP server drive. Playback goes through the
// generic MPRIS client; what MPRIS lacks (playing an item by id, listing
// playlists) goes to the app-specific module under players/.
const mpris = require('./mpris');
const catalog = require('./catalog');

const PLAYERS = [require('./players/deezer-desktop'), require('./players/deezer-tui')];
const PLAY_TYPES = ['track', 'album', 'playlist', 'artist'];

// DZ_PLAYER forces one; otherwise the one that is running, the playing one if both are.
async function pick() {
    const forced = process.env.DZ_PLAYER;
    if (forced) {
        const p = PLAYERS.find(p => p.id === forced);
        if (!p) throw new Error(`DZ_PLAYER must be one of ${PLAYERS.map(p => p.id).join(', ')}`);
        return p;
    }
    const up = new Set(await mpris.running(PLAYERS.map(p => p.bus)));
    const candidates = PLAYERS.filter(p => up.has(p.bus));
    if (!candidates.length) {
        throw new mpris.PlayerOffline(`No Deezer player is running (start ${PLAYERS.map(p => p.start).join(' or ')})`);
    }
    if (candidates.length === 1) return candidates[0];
    for (const p of candidates) {
        if ((await mpris.status(p.bus).catch(() => null))?.playing) return p;
    }
    return candidates[0];
}

async function status() {
    const p = await pick();
    const s = await mpris.status(p.bus);
    const { trackId, ...rest } = s;
    return { player: p.id, ...rest, link: p.link(s) };
}

const control = async action => mpris.control((await pick()).bus, action);
const raise = async () => mpris.raise((await pick()).bus);
const setVolume = async volume => mpris.setVolume((await pick()).bus, volume);
const setShuffle = async on => mpris.setShuffle((await pick()).bus, on);
const myPlaylists = async () => (await pick()).myPlaylists();

async function play({ type, id, radio }) {
    if (!PLAY_TYPES.includes(type)) throw new Error(`type must be one of ${PLAY_TYPES.join(', ')}`);
    if (!/^\d{1,20}$/.test(String(id))) throw new Error('id must be a numeric Deezer id');
    return (await pick()).play({ type, id: String(id), radio });
}

module.exports = {
    status, control, raise, setVolume, setShuffle, play, myPlaylists,
    search: catalog.search,
    PlayerOffline: mpris.PlayerOffline,
};
