// zik login against a fake deezer-tui daemon and a stub desktop launcher; never the real ones.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const readline = require('readline');

const ARL = 'ab'.repeat(96);
const REAL_PATH = process.env.PATH;
let dir, server;

// `outcome(arl)` decides what a Login leads to: { user }, { error } or { profiles: [{ USER_ID, BLOG_NAME }] }.
function startDaemon(outcome) {
    const state = { screen: 'Login', login_loading: false, login_error: null, family_profiles: [], user_name: null };
    const received = [];
    server = net.createServer(conn => {
        const send = () => conn.write(JSON.stringify({ Snapshot: state }) + '\n');
        const tick = setInterval(send, 40);
        conn.on('close', () => clearInterval(tick));
        conn.on('error', () => { });
        const finish = result => {
            state.login_loading = false;
            if (result.error) Object.assign(state, { screen: 'Login', login_error: result.error });
            else if (result.profiles) Object.assign(state, { screen: 'Login', family_profiles: result.profiles });
            else Object.assign(state, { screen: 'Main', user_name: result.user, family_profiles: [] });
        };
        readline.createInterface({ input: conn }).on('line', line => {
            const msg = JSON.parse(line);
            received.push(msg);
            if (msg.Login) {
                Object.assign(state, { login_loading: true, login_error: null });
                setTimeout(() => finish(outcome(msg.Login.arl)), 120);
            } else if (msg.SelectFamilyProfile) {
                state.login_loading = true;
                setTimeout(() => finish({ user: `profile ${msg.SelectFamilyProfile.profile_id}` }), 120);
            }
        });
        send();
    });
    return new Promise(resolve => server.listen(process.env.DEEZER_TUI_SOCKET, () => resolve(received)));
}

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-login-'));
    fs.mkdirSync(path.join(dir, 'bin'));
    process.env.DEEZER_TUI_SOCKET = path.join(dir, 'daemon.sock');
    process.env.XDG_CONFIG_HOME = path.join(dir, 'config');
    // Empty PATH dir: a launcher that is not the stub must not be found, so no real app can start.
    process.env.PATH = path.join(dir, 'bin');
});

afterEach(() => {
    process.env.PATH = REAL_PATH;
    server?.close();
    server = null;
    fs.rmSync(dir, { recursive: true, force: true });
});

test('parseArl takes a link, a full web link or the bare token, and nothing else', () => {
    const { parseArl } = require('../lib/login');
    assert.equal(parseArl(`deezer://autolog/${ARL}`), ARL);
    assert.equal(parseArl(`deezer://www.deezer.com/autolog/${ARL}/`), ARL);
    assert.equal(parseArl(`  ${ARL}\n`), ARL);
    assert.equal(parseArl('deezer://autolog/short'), null);
    assert.equal(parseArl('hello'), null);
});

test('tui login sends the token and reports the user', async () => {
    const received = await startDaemon(() => ({ user: 'Malo' }));
    const out = await require('../lib/player').login('deezer-tui', ARL);
    assert.deepEqual(out, { user: 'Malo' });
    assert.deepEqual(received, [{ Login: { arl: ARL } }]);
});

test('tui login fails with the daemon error and without echoing the token', async () => {
    await startDaemon(() => ({ error: 'Invalid ARL token' }));
    await assert.rejects(require('../lib/player').login('deezer-tui', ARL), e => {
        assert.match(e.message, /Invalid ARL token/);
        assert.ok(!e.message.includes(ARL));
        return true;
    });
});

test('tui login stops on a Family account without a way to choose', async () => {
    await startDaemon(() => ({ profiles: [{ USER_ID: 1, BLOG_NAME: 'Dad' }, { USER_ID: 2, BLOG_NAME: 'Kid' }] }));
    await assert.rejects(require('../lib/player').login('deezer-tui', ARL), /several profiles/);
});

test('tui login picks the chosen Family profile', async () => {
    const received = await startDaemon(() => ({ profiles: [{ USER_ID: 1, BLOG_NAME: 'Dad' }, { USER_ID: 2, BLOG_NAME: 'Kid' }] }));
    let offered;
    const out = await require('../lib/player').login('deezer-tui', ARL, {
        chooseProfile: async profiles => { offered = profiles; return '2'; },
    });
    assert.deepEqual(offered, [{ id: '1', name: 'Dad' }, { id: '2', name: 'Kid' }]);
    assert.deepEqual(out, { user: 'profile 2' });
    assert.deepEqual(received[1], { SelectFamilyProfile: { profile_id: 2 } });
});

test('tui login rejects a profile the account does not have', async () => {
    await startDaemon(() => ({ profiles: [{ USER_ID: 1, BLOG_NAME: 'Dad' }, { USER_ID: 2, BLOG_NAME: 'Kid' }] }));
    await assert.rejects(
        require('../lib/player').login('deezer-tui', ARL, { chooseProfile: async () => '9' }),
        /not one of this account's/);
});

test('desktop login hands the app a deezer://autolog link through its launcher', async () => {
    const record = path.join(dir, 'argv');
    const stub = path.join(dir, 'launcher');
    fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s' "$1" > ${record}\n`, { mode: 0o755 });
    fs.mkdirSync(process.env.XDG_CONFIG_HOME + '/jukebox', { recursive: true });
    fs.writeFileSync(process.env.XDG_CONFIG_HOME + '/jukebox/config.json', JSON.stringify({ launchers: { 'deezer-desktop': stub } }));
    const out = await require('../lib/player').login('deezer-desktop', ARL);
    assert.deepEqual(out, { user: null });
    for (let i = 0; i < 50 && !fs.existsSync(record); i++) await new Promise(r => setTimeout(r, 40));
    assert.equal(fs.readFileSync(record, 'utf8'), `deezer://autolog/${ARL}`);
});

test('an unknown player is refused', async () => {
    await assert.rejects(require('../lib/player').login('nope', ARL), /player must be one of/);
});

// A stub on PATH records what it was called with; nothing real is opened or launched.
function stubOnPath(name, body) {
    const file = path.join(dir, 'bin', name);
    fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

async function waitForFile(file) {
    for (let i = 0; i < 50 && !fs.existsSync(file); i++) await new Promise(r => setTimeout(r, 40));
    return fs.existsSync(file) && fs.readFileSync(file, 'utf8');
}

test('login --open for the desktop only opens the page when the deezer:// handler exists', async () => {
    const opened = path.join(dir, 'opened');
    stubOnPath('fake-browser', `printf '%s' "$*" > ${opened}`);
    stubOnPath('xdg-mime', 'echo dev.aunetx.deezer.desktop');
    fs.mkdirSync(process.env.XDG_CONFIG_HOME + '/jukebox', { recursive: true });
    fs.writeFileSync(process.env.XDG_CONFIG_HOME + '/jukebox/config.json', JSON.stringify({ browser: ['fake-browser', '--profile-directory=Default'] }));
    const { run, CALLBACK_URL } = require('../lib/login');
    await run(['deezer-desktop', '--open']);
    assert.equal(await waitForFile(opened), `--profile-directory=Default ${CALLBACK_URL}`);
});

// Scripted terminal: `answers` feed the menus in order, `secret` is what the hidden prompt returns.
function scriptedIo({ answers, secret, running = [] }) {
    const asked = [];
    return {
        asked,
        isTTY: true,
        running: async () => running,
        ask: async q => { asked.push(q); return answers.shift() ?? ''; },
        hidden: async () => secret,
    };
}

test('interactive login lists the installed players and logs the chosen one in', async () => {
    const record = path.join(dir, 'argv');
    stubOnPath('deezer-native', `printf '%s' "$1" > ${record}`);
    stubOnPath('xdg-mime', 'echo dev.aunetx.deezer.desktop');
    const io = scriptedIo({ answers: ['1', '2'], secret: `deezer://autolog/${ARL}` });
    await require('../lib/login').interactive(io);
    assert.match(io.asked[0], /1\) deezer-desktop \(installed\)/);
    assert.match(io.asked[0], /deezer-tui \(deezer-tui not found\)/);
    assert.match(io.asked[0], /spotify \(not implemented yet\)/);
    assert.match(io.asked[1], /1\) log in in the browser/);
    assert.equal(await waitForFile(record), `deezer://autolog/${ARL}`);
});

test('interactive login refuses a disabled choice and asks again', async () => {
    stubOnPath('deezer-native', 'true');
    stubOnPath('xdg-mime', 'echo dev.aunetx.deezer.desktop');
    const io = scriptedIo({ answers: ['3', '1', '2'], secret: `deezer://autolog/${ARL}` });
    await require('../lib/login').interactive(io);
    assert.equal(io.asked.length, 3);
});

test('interactive login reports when no player is installed', async () => {
    await assert.rejects(require('../lib/login').interactive(scriptedIo({ answers: [] })), /no supported player installed/);
});

test('interactive login asks to start deezer-tui before asking for a token', async () => {
    stubOnPath('deezer-tui', 'true');
    const io = scriptedIo({ answers: ['2'], secret: ARL, running: [] });
    await assert.rejects(require('../lib/login').interactive(io), /deezer-tui is not running/);
    assert.equal(io.asked.length, 1);
});

test('interactive login hands a token to a running deezer-tui', async () => {
    stubOnPath('deezer-tui', 'true');
    await startDaemon(() => ({ user: 'Malo' }));
    // no deezer:// handler here, so the hidden prompt comes first in the method list
    const io = scriptedIo({ answers: ['2', '1'], secret: ARL, running: ['deezer-tui'] });
    await require('../lib/login').interactive(io);
    assert.match(io.asked[1], /1\) paste the deezer:\/\/autolog\//);
});

test('login --list reports installed, running and automatic-login state per player', async () => {
    stubOnPath('deezer-native', 'true');
    stubOnPath('xdg-mime', 'echo dev.aunetx.deezer.desktop');
    const rows = await require('../lib/login').list();
    const desktop = rows.find(r => r.id === 'deezer-desktop');
    const tui = rows.find(r => r.id === 'deezer-tui');
    assert.equal(desktop.installed, true);
    assert.equal(desktop.autoLogin, true);
    assert.equal(tui.installed, false);
    assert.equal(tui.autoLogin, false);
});

test('tui loginState tells a signed-out daemon from a signed-in one', async () => {
    await startDaemon(() => ({ user: 'Malo' }));
    const player = require('../lib/player');
    assert.deepEqual(await player.loginState('deezer-tui'), { loggedIn: false, user: null });
    await player.login('deezer-tui', ARL);
    assert.deepEqual(await player.loginState('deezer-tui'), { loggedIn: true, user: 'Malo' });
});

test('loginState is null for a player that is not reachable', async () => {
    assert.equal(await require('../lib/player').loginState('deezer-tui'), null);
});

// A fake Chrome: a .desktop file that handles https, a stub binary, and a Local State with two profiles.
function installFakeChrome() {
    const apps = path.join(dir, 'share', 'applications');
    fs.mkdirSync(apps, { recursive: true });
    const bin = path.join(dir, 'bin', 'google-chrome-stable');
    const opened = path.join(dir, 'chrome-argv');
    fs.writeFileSync(bin, `#!/bin/sh\nprintf '%s' "$*" > ${opened}\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(apps, 'google-chrome.desktop'),
        `[Desktop Entry]\nName=Google Chrome\nExec=${bin} %U\nMimeType=text/html;x-scheme-handler/http;x-scheme-handler/https;\n\n[Desktop Action new]\nName=New Window\nExec=${bin} --new-window\n`);
    fs.writeFileSync(path.join(apps, 'not-a-browser.desktop'), '[Desktop Entry]\nName=Editor\nExec=/bin/true\nMimeType=text/plain;\n');
    process.env.XDG_DATA_HOME = path.join(dir, 'share');
    process.env.XDG_DATA_DIRS = path.join(dir, 'none');
    fs.mkdirSync(path.join(process.env.XDG_CONFIG_HOME, 'google-chrome'), { recursive: true });
    fs.writeFileSync(path.join(process.env.XDG_CONFIG_HOME, 'google-chrome', 'Local State'),
        JSON.stringify({ profile: { info_cache: { Default: { name: 'Perso' }, 'Profile 1': { name: 'Pro' } } } }));
    return { bin, opened };
}

test('browsers.detect finds the https handlers once each and reads Chromium profiles', () => {
    const { bin } = installFakeChrome();
    const browsers = require('../lib/browsers');
    const found = browsers.detect();
    assert.deepEqual(found.map(b => [b.name, b.command, b.family]), [['Google Chrome', bin, 'chromium']]);
    assert.deepEqual(browsers.profiles(found[0]), [{ dir: 'Default', name: 'Perso' }, { dir: 'Profile 1', name: 'Pro' }]);
});

test('interactive login opens the page in the chosen browser and profile, and saves the choice', async () => {
    const { bin, opened } = installFakeChrome();
    stubOnPath('deezer-native', 'true');
    stubOnPath('xdg-mime', 'echo dev.aunetx.deezer.desktop');
    // player 1, method 1 (browser), browser 2 (Chrome; 1 is the system default), profile 2 (Pro), save yes
    const io = scriptedIo({ answers: ['1', '1', '2', '2', ''] });
    await require('../lib/login').interactive(io);
    assert.equal(await waitForFile(opened), `--profile-directory=Profile 1 ${require('../lib/login').CALLBACK_URL}`);
    const saved = JSON.parse(fs.readFileSync(require('../lib/config').file(), 'utf8'));
    assert.deepEqual(saved.browser, [bin, '--profile-directory=Profile 1']);
});

test('interactive login keeps the configured browser when asked and saves nothing', async () => {
    const { opened } = installFakeChrome();
    stubOnPath('deezer-native', 'true');
    stubOnPath('xdg-mime', 'echo dev.aunetx.deezer.desktop');
    const config = require('../lib/config');
    config.save({ browser: [path.join(dir, 'bin', 'google-chrome-stable'), '--profile-directory=Default'], launchers: { x: 'y' } });
    const before = fs.readFileSync(config.file(), 'utf8');
    const io = scriptedIo({ answers: ['1', '1', '1'] });
    await require('../lib/login').interactive(io);
    assert.equal(await waitForFile(opened), `--profile-directory=Default ${require('../lib/login').CALLBACK_URL}`);
    assert.equal(fs.readFileSync(config.file(), 'utf8'), before);
});

test('login --browsers lists the configured browser and the detected ones with their profiles', () => {
    const { bin } = installFakeChrome();
    require('../lib/config').save({ browser: ['x'] });
    const out = require('../lib/login').browserChoices();
    assert.deepEqual(out.configured, ['x']);
    assert.deepEqual(out.detected, [{ name: 'Google Chrome', command: bin, family: 'chromium', profiles: [{ dir: 'Default', name: 'Perso' }, { dir: 'Profile 1', name: 'Pro' }] }]);
});

test('login --open takes the browser from --browser/--browser-arg and saves it with --save-browser', async () => {
    const { bin, opened } = installFakeChrome();
    stubOnPath('deezer-native', 'true');
    stubOnPath('xdg-mime', 'echo dev.aunetx.deezer.desktop');
    const { run, CALLBACK_URL } = require('../lib/login');
    await run(['deezer-desktop', '--open', '--browser', bin, '--browser-arg', '--profile-directory=Profile 1', '--save-browser']);
    assert.equal(await waitForFile(opened), `--profile-directory=Profile 1 ${CALLBACK_URL}`);
    assert.deepEqual(require('../lib/config').load().browser, [bin, '--profile-directory=Profile 1']);
    await run(['deezer-desktop', '--open', '--browser', 'default', '--save-browser']);
    assert.equal(require('../lib/config').load().browser, undefined);
});

test('--browser-arg without --browser is refused', async () => {
    await assert.rejects(require('../lib/login').run(['deezer-desktop', '--open', '--browser-arg', 'x']), /--browser <command\|default> is required/);
});

test('config.save keeps the other keys and the 0600 mode', () => {
    const config = require('../lib/config');
    config.save({ launchers: { a: 'b' } });
    config.save({ browser: ['x'] });
    config.save({ launchers: undefined });
    assert.deepEqual(config.load(), { browser: ['x'] });
    assert.equal(fs.statSync(config.file()).mode & 0o777, 0o600);
});
