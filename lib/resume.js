// Where the listening stopped: the last track and the position in it, kept per machine so that
// `zik play` can pick it up after a restart. Deezer's own sync (web, other devices) is not read.
const fs = require('fs');
const os = require('os');
const path = require('path');

// Computed on each call so a test can point XDG_STATE_HOME elsewhere.
const file = () => path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'jukebox', 'last.json');

const trackId = link => /\/track\/(\d+)$/.exec(link || '')?.[1] || null;

// Keeps a status worth resuming from: a loaded track with a known id, and the player's queue when it gives one
// ({ tracks, index }, deezer-tui), so that a mix or a playlist resumes as it was and not as the track's album.
function save(status, queue = null) {
    const track = trackId(status.link);
    if (!track || !status.title) return false;
    const { title, artist, album, position, duration } = status;
    const last = { track, title, artist, album, position, duration, savedAt: new Date().toISOString() };
    const kept = queueHolds(queue, track) ? queue : moveTo(queue, track) ?? moveTo(load()?.queue, track);
    if (kept) last.queue = kept;
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(last, null, 2) + '\n');
    return true;
}

// Without a fresh queue, the one saved before still holds a track it contains (next, previous): its index moves there,
// the first match from the saved position on.
function moveTo(queue, track) {
    const ids = (queue?.tracks ?? []).map(t => String(t.SNG_ID));
    const after = ids.indexOf(String(track), queue?.index ?? 0);
    const index = after >= 0 ? after : ids.indexOf(String(track));
    return index >= 0 ? { ...queue, index } : null;
}

// A queue is worth restoring only when its current entry is the saved track.
const queueHolds = (queue, track) => String(queue?.tracks?.[queue.index]?.SNG_ID ?? '') === String(track);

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

module.exports = { file, trackId, save, load, seekTarget, queueHolds };
