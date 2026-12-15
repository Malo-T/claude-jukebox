// Linux backend: the transport over MPRIS. Services reach lib/mpris.js directly for what MPRIS has beyond it.
const mpris = require('../mpris');

module.exports = {
    name: 'mpris',
    list: mpris.list,
    status: mpris.status,
    control: mpris.control,
    seek: mpris.seek,
    setVolume: mpris.setVolume,
    setShuffle: mpris.setShuffle,
    raise: mpris.raise,
    quit: mpris.quit,
    address: id => `${mpris.PREFIX}${id}`,
};
