// `zik login`: hands a Deezer ARL (the `arl` cookie, a full-access credential) to a player.
// The token is read from the clipboard, a pipe or a hidden prompt, never from argv, and never printed.
const { spawn, execFileSync } = require('child_process');
const readline = require('readline');
const config = require('./config');
const browsers = require('./browsers');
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

function openPage(url, browser) {
    const [cmd, ...args] = browser || config.browser() || ['xdg-open'];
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
    throw new Error(`which player? zik login <${player.PLAYERS.map(p => p.id).join('|')}> (or run zik login alone in a terminal for the interactive mode)`);
}

function profileChooser(wanted, io) {
    return async profiles => {
        if (wanted) {
            const hit = profiles.find(p => p.id === wanted) || profiles.find(p => p.name.toLowerCase() === wanted.toLowerCase());
            if (!hit) throw new Error(`no profile ${wanted}; choose one of: ${profiles.map(p => `${p.id} (${p.name})`).join(', ')}`);
            return hit.id;
        }
        if (!io.isTTY) {
            throw new Error(`this account has several profiles, pass --profile <id|name>: ${profiles.map(p => `${p.id} (${p.name})`).join(', ')}`);
        }
        const n = Number(await io.ask(`Profiles:\n${profiles.map((p, i) => `  ${i + 1}) ${p.name}`).join('\n')}\nChoose [1-${profiles.length}]: `));
        if (!profiles[n - 1]) throw new Error('no such profile');
        return profiles[n - 1].id;
    };
}

const realIo = () => ({ isTTY: !!process.stdin.isTTY, ask, hidden: readHidden, running: () => player.running().catch(() => []) });

// method: 'browser' (open the login page), 'clipboard' (read the link once), 'paste' (hidden prompt, or a pipe).
async function perform({ target, method, profile, browser }, io) {
    if (method === 'browser') {
        openPage(CALLBACK_URL, browser);
        if (player.PLAYERS.find(p => p.id === target)?.browserLogin && hasDeezerHandler()) {
            console.error(`Log in on the page that opens: the browser hands the login to ${target} by itself.`);
            return;
        }
        console.error('Log in on the page that opens, then copy the "Ouvrir Deezer" link (right-click, copy link address).');
        // wl-paste grabs the focus on GNOME Wayland, so the clipboard is never polled: one read, once the user says so.
        if (!io.isTTY) {
            console.error(`Then run: zik login ${target} --clipboard`);
            return;
        }
        await io.ask('Press Enter once the link is copied… ');
    }

    let input;
    if (method === 'browser' || method === 'clipboard') {
        input = readClipboard();
        if (input === null) throw new Error('no clipboard tool found (wl-paste, xclip or xsel)');
    } else if (!io.isTTY) {
        input = await readPipe();
    } else {
        input = await io.hidden('Paste the deezer://autolog/… link or the arl token (hidden), then Enter: ');
    }

    const arl = parseArl(input);
    if (!arl) throw new Error('no Deezer login link or arl token in the input (expected deezer://autolog/<token>)');

    const { user } = await player.login(target, arl, { chooseProfile: profileChooser(profile, io) });
    console.log(user ? `${target}: logged in as ${user}` : `${target}: login link sent to the app, check that it is signed in`);
}

async function choose(io, title, options) {
    const lines = options.map((o, i) => `  ${o.disabled ? '-' : i + 1}) ${o.label}${o.disabled ? ` (${o.disabled})` : ''}`);
    for (;;) {
        const answer = (await io.ask(`${title}\n${lines.join('\n')}\nChoose [1]: `)).trim() || '1';
        const hit = options[Number(answer) - 1];
        if (hit && !hit.disabled) return hit;
        console.error('Not an available choice.');
    }
}

// What `zik login --list` prints: one row per player, for a front end that asks the questions itself (the /zik mod).
async function list() {
    const running = await realIo().running();
    const handler = hasDeezerHandler();
    return Promise.all(player.PLAYERS.map(async p => {
        const command = config.launcher(p);
        const up = running.includes(p.id);
        return {
            id: p.id, command, installed: !!config.resolveCommand(command), running: up, autoLogin: !!p.browserLogin && handler,
            login: up ? await player.loginState(p.id) : null,
        };
    }));
}

// What `zik login --browsers` prints for a front end: the configured browser and the detected ones with their profiles.
function browserChoices() {
    return {
        configured: config.browser(),
        detected: browsers.detect().map(b => ({ name: b.name, command: b.command, family: b.family, profiles: browsers.profiles(b) })),
    };
}

// Which browser opens the login page. Returns the command to use ([cmd, ...args]) or undefined for the configured/default one;
// a choice other than "keep" can be saved in the config for the next logins.
async function chooseBrowser(io) {
    const current = config.browser();
    const options = [];
    if (current) options.push({ label: `keep the configured one (${current.join(' ')})`, keep: true });
    options.push({ label: 'system default browser', command: null });
    for (const b of browsers.detect()) {
        const profiles = browsers.profiles(b);
        options.push({ label: `${b.name}${b.family === 'firefox' ? ' (profile cannot be chosen)' : ''}`, browser: b, profiles });
    }
    options.push({ label: 'other (type a command)', other: true });
    const picked = await choose(io, 'Which browser opens the login page?', options);
    if (picked.keep) return undefined;

    let command = null;
    if (picked.other) {
        const words = (await io.ask('Command, with its arguments: ')).trim().split(/\s+/).filter(Boolean);
        if (!words.length) throw new Error('no command given');
        command = words;
    } else if (picked.browser) {
        let profile;
        if (picked.profiles.length > 1) {
            profile = (await choose(io, `Which ${picked.browser.name} profile?`, picked.profiles.map(p => ({ label: p.name, profile: p })))).profile;
        }
        command = browsers.commandFor(picked.browser, profile);
    }
    const save = (await io.ask(`Use ${command ? command.join(' ') : 'the system default'} for the next logins too? [Y/n] `)).trim().toLowerCase();
    if (save !== 'n') config.save({ browser: command || undefined });
    return command || undefined;
}

// `zik login` with no argument: find the installed players, then ask which one and how to log in.
async function interactive(io = realIo()) {
    const running = await io.running();
    const rows = player.PLAYERS.map(p => {
        const command = config.launcher(p);
        const file = config.resolveCommand(command);
        return { p, command, file, up: running.includes(p.id) };
    });
    const options = [
        ...rows.map(r => ({
            label: `${r.p.id}${r.file ? (r.up ? ' (running)' : ' (installed)') : ''}`,
            disabled: r.file ? null : `${r.command} not found`,
            row: r,
        })),
        { label: 'spotify', disabled: 'not implemented yet' },
        { label: 'other player', disabled: 'not supported' },
    ];
    if (!rows.some(r => r.file)) {
        throw new Error(`no supported player installed (looked for ${rows.map(r => r.command).join(', ')}); set launchers.<player> in ${config.file()} if it lives elsewhere`);
    }
    const { row } = await choose(io, 'Which player?', options);

    // deezer-tui keeps the token in its daemon: it has to be running to receive one.
    if (row.p.id === 'deezer-tui' && !row.up) {
        throw new Error(`deezer-tui is not running: start it (\`${row.command}\`, log in screen is fine), close its window, and run zik login again`);
    }

    const byBrowser = row.p.browserLogin && hasDeezerHandler();
    const methods = [
        { label: `log in in the browser (${(config.browser() || ['system default']).join(' ')})${byBrowser ? ': the app is signed in automatically' : ': you copy the "Ouvrir Deezer" link'}`, method: 'browser' },
        { label: 'paste the deezer://autolog/ link or the arl token (hidden input)', method: 'paste' },
        { label: 'read the link from the clipboard (already copied)', method: 'clipboard' },
    ];
    if (!byBrowser) methods.unshift(methods.splice(1, 1)[0]);
    const { method } = await choose(io, 'How do you want to log in?', methods);
    const browser = method === 'browser' ? await chooseBrowser(io) : undefined;
    await perform({ target: row.p.id, method, browser }, io);
}

// args: [player] [--open] [--clipboard] [--profile <id|name>]; no args at a terminal starts the interactive mode.
async function run(args) {
    if (args.includes('--list')) return console.log(JSON.stringify(await list(), null, 2));
    if (args.includes('--browsers')) return console.log(JSON.stringify(browserChoices(), null, 2));
    if (!args.length && process.stdin.isTTY) return interactive();
    const flags = new Set();
    const positional = [];
    let profile, browserCmd;
    const browserArgs = [];
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--profile') profile = args[++i];
        else if (args[i] === '--browser') browserCmd = args[++i];
        else if (args[i] === '--browser-arg') browserArgs.push(args[++i]);
        else if (args[i].startsWith('--')) flags.add(args[i]);
        else positional.push(args[i]);
    }
    const target = await chooseTarget(positional[0]);
    const method = flags.has('--open') ? 'browser' : flags.has('--clipboard') ? 'clipboard' : 'paste';
    // `--browser default` means the system default browser; `--save-browser` keeps the choice in the config.
    if (browserCmd === undefined && (browserArgs.length || flags.has('--save-browser'))) throw new Error('--browser <command|default> is required with --browser-arg and --save-browser');
    const command = browserCmd === undefined ? undefined : browserCmd === 'default' ? null : [browserCmd, ...browserArgs];
    if (command === null && browserArgs.length) throw new Error('--browser-arg needs a browser command, not default');
    if (command !== undefined && flags.has('--save-browser')) config.save({ browser: command || undefined });
    return perform({ target, method, profile, browser: command || undefined }, realIo());
}

module.exports = { run, interactive, list, browserChoices, parseArl, CALLBACK_URL };
