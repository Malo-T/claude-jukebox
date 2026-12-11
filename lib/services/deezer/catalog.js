// Deezer's public catalogue API: no login, the same for every player.
const SEARCH_TYPES = ['track', 'album', 'artist', 'playlist'];

async function api(path) {
    const body = await (await fetch(`https://api.deezer.com/${path}`)).json();
    if (body.error) throw new Error(body.error.message || `Deezer API: ${path} failed`);
    return body;
}

async function search({ query, type = 'track', limit = 10 }) {
    const q = String(query || '').trim();
    if (!q) throw new Error('query is required');
    if (!SEARCH_TYPES.includes(type)) throw new Error(`type must be one of ${SEARCH_TYPES.join(', ')}`);
    const n = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
    const endpoint = type === 'track' ? 'search' : `search/${type}`;
    const body = await api(`${endpoint}?q=${encodeURIComponent(q)}&limit=${n}`);
    return body.data.map(it => {
        switch (type) {
            case 'track': return { type, id: String(it.id), title: it.title, artist: it.artist?.name, album: it.album?.title, duration: it.duration };
            case 'album': return { type, id: String(it.id), title: it.title, artist: it.artist?.name, tracks: it.nb_tracks };
            case 'artist': return { type, id: String(it.id), name: it.name, fans: it.nb_fan };
            case 'playlist': return { type, id: String(it.id), title: it.title, tracks: it.nb_tracks, owner: it.user?.name };
        }
    });
}

const track = id => api(`track/${encodeURIComponent(id)}`);

module.exports = { search, track };
