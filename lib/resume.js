// Where the listening stopped: the last track and the position in it, kept per machine so that
// `zik play` can pick it up after a restart. Deezer's own sync (web, other devices) is not read.
const fs = require('fs');
const os = require('os');
const path = require('path');

// Computed on each call so a test can point XDG_STATE_HOME elsewhere.
const file = () => path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'jukebox', 'last.json');

const trackId = link => /\/track\/(\d+)$/.exec(link || '')?.[1] || null;

// Keeps a status worth resuming from: a loaded track with a known id.
function save(status) {
    const track = trackId(status.link);
    if (!track || !status.title) return false;
    const { title, artist, album, position, duration } = status;
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify({ track, title, artist, album, position, duration, savedAt: new Date().toISOString() }, null, 2) + '\n');
    return true;
}

function load() {
    try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return null; }
}

// Seconds to seek to, or 0 to start the track over: a few seconds in is not worth a seek, and a track
// saved at its very end would stop at once.
function seekTarget(last) {
    const { position = 0, duration = 0 } = last;
    if (position < 5) return 0;
    return duration && position >= duration - 5 ? 0 : position;
}

module.exports = { file, trackId, save, load, seekTarget };
