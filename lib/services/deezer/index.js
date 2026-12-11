// Deezer: one public catalogue, whose ids both apps play.
const catalog = require('./catalog');

module.exports = {
    id: 'deezer',
    name: 'Deezer',
    search: catalog.search,
    isId: id => /^\d{1,20}$/.test(id),
    players: [require('./desktop'), require('./tui')],
};
