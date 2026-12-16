// What the user picked with `zik player use`, `zik hide` and `zik show`, kept per machine in the state dir:
// { player: id of the player to drive, hidden: true to hide the band }.
const fs = require('fs');
const platform = require('./platform');
const path = require('path');

const file = () => path.join(platform.stateDir(), 'ui.json');

function load() {
    try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; }
}

// Merges `values` into the file; an undefined value removes its key.
function save(values) {
    const next = { ...load() };
    for (const [k, v] of Object.entries(values)) { if (v === undefined) delete next[k]; else next[k] = v; }
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(next, null, 2) + '\n');
}

module.exports = { file, load, save };
