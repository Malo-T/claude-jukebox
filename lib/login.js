// `zik login`: hands a Deezer ARL (the `arl` cookie, a full-access credential) to a player.
// The token is read from the clipboard, a pipe or a hidden prompt, never from argv, and never printed.
const { spawn, execFileSync } = require('child_process');
const readline = require('readline');
const config = require('./config');
const player = require('./player');

const CALLBACK_URL = 'https://www.deezer.com/desktop/login/electron/callback';

// Accepts `deezer://autolog/<arl>`, `deezer://www.deezer.com/autolog/<arl>` or the bare token.
function parseArl(input) {
    const m = /autolog\/([0-9a-f]{128,})/i.exec(String(input)) || /^\s*([0-9a-f]{128,})\s*$/i.exec(String(input));
    return m ? m[1] : null;
}

function readClipboard() {
    for (const [cmd, args] of [['wl-paste', ['-n']], ['xclip', ['-selection', 'clipboard', '-o']], ['xsel', ['-ob']]]) {
        try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { }
    }
    return null;
}

// True when a program is registered for deezer:// links, so the browser can hand the login over by itself.
function hasDeezerHandler() {
    try {
        return execFileSync('xdg-mime', ['query', 'default', 'x-scheme-handler/deezer'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== '';
    } catch { return false; }
}

function openPage(url) {
    const [cmd, ...args] = config.browser() || ['xdg-open'];
    spawn(cmd, [...args, url], { detached: true, stdio: 'ignore' })
        .on('error', e => console.error(`could not open ${cmd}: ${e.message}. Open ${url} yourself.`))
        .unref();
}

const readPipe = () => new Promise(resolve => {
    let data = '';
    process.stdin.setEncoding('utf8').on('data', c => { data += c; }).on('end', () => resolve(data));
});

// Reads a line from the terminal without echoing it.
function readHidden(prompt) {
    return new Promise((resolve, reject) => {
        const stdin = process.stdin;
        process.stderr.write(prompt);
        stdin.setRawMode(true);
        stdin.resume();
        stdin.setEncoding('utf8');
        let text = '';
        const done = fn => { stdin.setRawMode(false); stdin.pause(); stdin.removeListener('data', onData); process.stderr.write('\n'); fn(); };
        const onData = chunk => {
            for (const ch of chunk) {
                if (ch === '\r' || ch === '\n') return done(() => resolve(text));
                if (ch === '\x03') return done(() => reject(new Error('cancelled')));
                if (ch === '\x7f' || ch === '\b') text = text.slice(0, -1);
                else text += ch;
            }
        };
        stdin.on('data', onData);
    });
}

async function ask(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    try { return await new Promise(r => rl.question(question, r)); } finally { rl.close(); }
}

async function chooseTarget(id) {
    if (id) return id;
    const running = await player.running();
    if (running.length === 1) return running[0];
    throw new Error(`which player? zik login <${player.PLAYERS.map(p => p.id).join('|')}>`);
}

function profileChooser(wanted) {
    return async profiles => {
        if (wanted) {
            const hit = profiles.find(p => p.id === wanted) || profiles.find(p => p.name.toLowerCase() === wanted.toLowerCase());
            if (!hit) throw new Error(`no profile ${wanted}; choose one of: ${profiles.map(p => `${p.id} (${p.name})`).join(', ')}`);
            return hit.id;
        }
        const list = profiles.map((p, i) => `  ${i + 1}) ${p.name}`).join('\n');
        if (!process.stdin.isTTY) {
            throw new Error(`this account has several profiles, pass --profile <id|name>: ${profiles.map(p => `${p.id} (${p.name})`).join(', ')}`);
        }
        const n = Number(await ask(`Profiles:\n${list}\nChoose [1-${profiles.length}]: `));
        if (!profiles[n - 1]) throw new Error('no such profile');
        return profiles[n - 1].id;
    };
}

// args: [player] [--open] [--clipboard] [--profile <id|name>]
async function run(args) {
    const flags = new Set();
    const positional = [];
    let profile;
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--profile') profile = args[++i];
        else if (args[i].startsWith('--')) flags.add(args[i]);
        else positional.push(args[i]);
    }
    const target = await chooseTarget(positional[0]);

    if (flags.has('--open')) {
        openPage(CALLBACK_URL);
        if (player.PLAYERS.find(p => p.id === target)?.browserLogin && hasDeezerHandler()) {
            console.error(`Log in on the page that opens: the browser hands the login to ${target} by itself.`);
            return;
        }
        console.error('Log in on the page that opens, then copy the "Ouvrir Deezer" link (right-click, copy link address).');
        // wl-paste grabs the focus on GNOME Wayland, so the clipboard is never polled: one read, once the user says so.
        if (!process.stdin.isTTY) {
            console.error(`Then run: zik login ${target} --clipboard`);
            return;
        }
        await ask('Press Enter once the link is copied… ');
    }

    let input;
    if (flags.has('--open') || flags.has('--clipboard')) {
        input = readClipboard();
        if (input === null) throw new Error('no clipboard tool found (wl-paste, xclip or xsel)');
    } else if (!process.stdin.isTTY) {
        input = await readPipe();
    } else {
        input = await readHidden('Paste the deezer://autolog/… link or the arl token (hidden), then Enter: ');
    }

    const arl = parseArl(input);
    if (!arl) throw new Error('no Deezer login link or arl token in the input (expected deezer://autolog/<token>)');

    const { user } = await player.login(target, arl, { chooseProfile: profileChooser(profile) });
    console.log(user ? `${target}: logged in as ${user}` : `${target}: login link sent to the app, check that it is signed in`);
}

module.exports = { run, parseArl, CALLBACK_URL };
