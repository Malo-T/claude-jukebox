// Finds the browsers installed on the machine and, for the Chromium family, their profiles.
// Only what the login page needs: which command opens a URL in which browser and profile.
const fs = require('fs');
const os = require('os');
const path = require('path');

// Chromium-based browsers: command pattern -> where their profiles live, under the config home.
const CHROMIUM = [
    { match: /google-chrome|chrome-stable|^chrome$/, data: 'google-chrome' },
    { match: /chromium/, data: 'chromium' },
    { match: /brave/, data: 'BraveSoftware/Brave-Browser' },
    { match: /microsoft-edge|msedge/, data: 'microsoft-edge' },
    { match: /vivaldi/, data: 'vivaldi' },
];
const FIREFOX = /firefox|librewolf|waterfox/;

const configHome = () => process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');

function dataDirs() {
    const home = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
    const dirs = (process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(Boolean);
    return [home, ...dirs].map(d => path.join(d, 'applications'));
}

// The [Desktop Entry] group of a .desktop file, as key/value pairs (actions such as "New Window" are skipped).
function readEntry(file) {
    const entry = {};
    let inEntry = false;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (line.startsWith('[')) { inEntry = line.trim() === '[Desktop Entry]'; continue; }
        const m = inEntry && /^([A-Za-z-]+)=(.*)$/.exec(line);
        if (m && !(m[1] in entry)) entry[m[1]] = m[2];
    }
    return entry;
}

// The program of an Exec line: the first word, past `env VAR=x` and without %U-style codes.
function execCommand(exec) {
    const words = exec.trim().split(/\s+/).filter(w => !w.startsWith('%'));
    while (words[0] === 'env' || /^[A-Z_]+=/.test(words[0] || '')) words.shift();
    return words[0] || null;
}

function familyOf(command) {
    const name = path.basename(command).toLowerCase();
    const chromium = CHROMIUM.find(c => c.match.test(name));
    if (chromium) return { family: 'chromium', data: chromium.data };
    if (FIREFOX.test(name)) return { family: 'firefox' };
    return { family: 'other' };
}

// Browsers that handle https links, one per command: [{ name, command, family, data? }].
function detect() {
    const found = new Map();
    for (const dir of dataDirs()) {
        let files;
        try { files = fs.readdirSync(dir).filter(f => f.endsWith('.desktop')); } catch { continue; }
        for (const f of files) {
            let entry;
            try { entry = readEntry(path.join(dir, f)); } catch { continue; }
            if (entry.NoDisplay === 'true' || !/x-scheme-handler\/https?(;|$)/.test(entry.MimeType || '')) continue;
            const command = entry.Exec && execCommand(entry.Exec);
            if (!command || found.has(command)) continue;
            found.set(command, { name: entry.Name || path.basename(command), command, ...familyOf(command) });
        }
    }
    return [...found.values()];
}

// Profiles of a Chromium-family browser: [{ dir, name }], from its Local State file.
function profiles(browser) {
    if (browser.family !== 'chromium' || !browser.data) return [];
    try {
        const state = JSON.parse(fs.readFileSync(path.join(configHome(), browser.data, 'Local State'), 'utf8'));
        return Object.entries(state.profile?.info_cache || {}).map(([dir, v]) => ({ dir, name: v.name || dir }));
    } catch { return []; }
}

// The `browser` value for the config: the command, plus the profile flag when one is chosen.
const commandFor = (browser, profile) => profile ? [browser.command, `--profile-directory=${profile.dir}`] : [browser.command];

module.exports = { detect, profiles, commandFor, execCommand };
