// The band settings the user picks with `zik config` or `/zik config`, kept per machine in ui.json under `band`.
// A value set here wins over the plugin option of the same name (`/config` in Claude Code).
const prefs = require('./prefs');

const ICONS = ['braille', 'mirror', 'scroll', 'wave', 'none'];
// Kept in step with SEPARATORS in hooks/separator.tsx by test/separator.test.js.
const SEPARATORS = ['space', 'line', 'tint', 'box', 'square', 'open'];
const NAMES = ['none', 'left', 'center', 'right'];
const WIDTH = { min: 20, max: 200 };

// key -> { values } for a choice, or { number: [min, max] } for a number.
const SCHEMA = {
    icon: { values: ICONS, doc: 'animated icon before the title' },
    width: { number: [WIDTH.min, WIDTH.max], doc: 'width of the player in columns' },
    placement: { values: ['left', 'center', 'right'], doc: 'where the player sits in the band' },
    buttons: { values: ['left', 'right'], doc: 'side of the title for the buttons' },
    separator: { values: SEPARATORS, doc: 'how the player is set apart from the conversation: a blank row, a rule, a tint, a frame' },
    name: { values: NAMES, doc: 'where the player name sits in the separator' },
    players: { values: ['all', 'supported'], doc: 'all: any MPRIS player, supported: only the Deezer players' },
};
const KEYS = Object.keys(SCHEMA);

// The value to store, or an error naming what is accepted.
function parse(key, raw) {
    const s = SCHEMA[key];
    if (!s) throw new Error(`unknown setting ${key} (${KEYS.join(', ')})`);
    if (s.number) {
        const n = Number(raw);
        if (!Number.isInteger(n) || n < s.number[0] || n > s.number[1]) throw new Error(`${key} takes a whole number from ${s.number[0]} to ${s.number[1]}`);
        return n;
    }
    if (!s.values.includes(raw)) throw new Error(`${key} takes ${s.values.join(', ')}`);
    return raw;
}

// What is stored, ignoring any entry that no longer fits the schema (a hand-edited file).
function load() {
    const stored = prefs.load().band;
    const out = {};
    if (!stored || typeof stored !== 'object') return out;
    for (const key of KEYS) {
        if (stored[key] === undefined) continue;
        try { out[key] = parse(key, stored[key]); } catch { }
    }
    return out;
}

// `value` undefined (or 'default') removes the key: the plugin option applies again.
function set(key, value) {
    const next = { ...load() };
    if (value === undefined || value === 'default') {
        if (!SCHEMA[key]) throw new Error(`unknown setting ${key} (${KEYS.join(', ')})`);
        delete next[key];
    } else next[key] = parse(key, value);
    prefs.save({ band: Object.keys(next).length ? next : undefined });
    return next[key];
}

module.exports = { SCHEMA, KEYS, ICONS, SEPARATORS, NAMES, load, set, parse };
