// The Deezer desktop app from the deezer-linux fork. OpenUri and the
// Playlists interface come from the fork's patches 20 and 21.
const { spawn } = require('child_process');
const mpris = require('../../mpris');
const config = require('../../config');

const BUS = 'deezer';
const PLAYLISTS = 'org.mpris.MediaPlayer2.Playlists';

// For an artist, radio (default) plays their mix, otherwise their top tracks.
function play({ type, id, radio }) {
    if (type === 'track' && radio) throw new Error('Deezer desktop opens no mix from a track: play the artist instead, or use deezer-tui.');
    const suffix = type === 'artist' && radio === false ? '/top_track' : '';
    return mpris.openUri(BUS, `https://www.deezer.com/${type}/${id}${suffix}`);
}

const myPlaylists = () => mpris.connect(BUS, async ({ iface }) => {
    const list = mpris.unwrap(await iface(PLAYLISTS).GetPlaylists(0, 10000, 'UserDefined', false));
    return list.map(([path, title]) => ({ id: path.split('/p').pop(), title }));
});

// MPRIS says nothing about the session. Playlists are the one sign: some mean signed in, none means unknown
// (a fresh login lists none for a while, and an account may have none).
const loginState = () => mpris.connect(BUS, async ({ get }) => {
    const count = await get(PLAYLISTS, 'PlaylistCount');
    return { loggedIn: count > 0 ? true : null, user: null };
});

// The app takes `deezer://autolog/<arl>` as a deep link, from a second instance or at start-up.
async function login(arl) {
    const command = config.launcher(module.exports);
    const file = config.resolveCommand(command);
    if (!file) throw new Error(`\`${command}\` not found: install ${module.exports.install} or set launchers.deezer-desktop in ${config.file()}`);
    spawn(file, [`deezer://autolog/${arl}`], { detached: true, stdio: 'ignore' }).unref();
    return { user: null };
}

module.exports = {
    id: 'deezer-desktop',
    bus: BUS,
    start: 'deezer-native',
    install: 'https://github.com/Malo-T/deezer-linux (branch jukebox, see the README)',
    play,
    myPlaylists,
    login,
    loginState,
    browserLogin: true, // the browser hands deezer://autolog/ to the app itself once the handler is registered
    link: s => s.link,
};
