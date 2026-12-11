// The Deezer desktop app from the deezer-linux fork. OpenUri and the
// Playlists interface come from the fork's patches 20 and 21.
const mpris = require('../../mpris');

const BUS = 'deezer';
const PLAYLISTS = 'org.mpris.MediaPlayer2.Playlists';

// For an artist, radio (default) plays their mix, otherwise their top tracks.
function play({ type, id, radio }) {
    const suffix = type === 'artist' && radio === false ? '/top_track' : '';
    return mpris.openUri(BUS, `https://www.deezer.com/${type}/${id}${suffix}`);
}

const myPlaylists = () => mpris.connect(BUS, async ({ iface }) => {
    const list = mpris.unwrap(await iface(PLAYLISTS).GetPlaylists(0, 10000, 'UserDefined', false));
    return list.map(([path, title]) => ({ id: path.split('/p').pop(), title }));
});

module.exports = {
    id: 'deezer-desktop',
    bus: BUS,
    start: 'bin/deezer-native',
    play,
    myPlaylists,
    link: s => s.link,
};
