// Turns what the user typed into a position in seconds: `90`, `1:30`, `1:02:03` (absolute) or
// `+10` / `-10` (relative to the current position). The result stays inside the track.
function parse(spec, position, duration) {
    const m = /^([+-])?(\d+(?::\d{1,2}){0,2})$/.exec(String(spec ?? '').trim());
    if (!m) throw new Error('position must be seconds (90), a time (1:30) or a shift (+10, -10)');
    const seconds = m[2].split(':').reduce((total, part) => total * 60 + Number(part), 0);
    const target = m[1] === '+' ? position + seconds : m[1] === '-' ? position - seconds : seconds;
    const end = duration > 0 ? duration : Infinity;
    return Math.min(Math.max(target, 0), end);
}

module.exports = { parse };
