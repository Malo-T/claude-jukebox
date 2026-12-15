// Linux backend: the transport over MPRIS. Services reach lib/mpris.js directly for what MPRIS has beyond it.
const mpris = require('../mpris');

module.exports = {
    name: 'mpris',
    list: mpris.list,
    status: mpris.status,
    control: mpris.control,
    // MPRIS moves within a track named by its object path: without one, nothing is loaded.
    seek: async (id, trackId, seconds) => {
        if (!trackId) throw new Error('Nothing loaded: there is no track to move in.');
        return mpris.seek(id, trackId, seconds);
    },
    setVolume: mpris.setVolume,
    setShuffle: mpris.setShuffle,
    raise: mpris.raise,
    quit: mpris.quit,
    address: id => `${mpris.PREFIX}${id}`,
};
