const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const platform = require('../lib/platform');

const tmp = prefix => fs.mkdtempSync(path.join(os.tmpdir(), `jukebox-platform-${prefix}-`));
const withEnv = (vars, fn) => {
    const saved = Object.fromEntries(Object.keys(vars).map(k => [k, process.env[k]]));
    for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    try { return fn(); } finally {
        for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
};
const touch = (dir, name) => { const f = path.join(dir, name); fs.writeFileSync(f, ''); fs.chmodSync(f, 0o755); return f; };

test('config and state go to APPDATA and LOCALAPPDATA on Windows, to XDG elsewhere', () => {
    withEnv({ JUKEBOX_PLATFORM: 'win32', APPDATA: '/roaming', LOCALAPPDATA: '/local' }, () => {
        assert.equal(platform.configDir(), path.join('/roaming', 'jukebox'));
        assert.equal(platform.stateDir(), path.join('/local', 'jukebox'));
        assert.equal(require('../lib/config').file(), path.join('/roaming', 'jukebox', 'config.json'));
        assert.equal(require('../lib/prefs').file(), path.join('/local', 'jukebox', 'ui.json'));
    });
    withEnv({ JUKEBOX_PLATFORM: 'linux', XDG_CONFIG_HOME: '/cfg', XDG_STATE_HOME: '/state' }, () => {
        assert.equal(platform.configDir(), path.join('/cfg', 'jukebox'));
        assert.equal(platform.stateDir(), path.join('/state', 'jukebox'));
    });
});

test('on Windows a command is looked up along a ; PATH, with the PATHEXT extensions', () => {
    const [a, b] = [tmp('a'), tmp('b')];
    const exe = touch(b, 'Spotify.exe');
    const cmd = touch(a, 'zik.cmd');
    withEnv({ JUKEBOX_PLATFORM: 'win32', PATH: `${a};${b}`, PATHEXT: '.exe;.cmd' }, () => {
        assert.equal(platform.resolveCommand('Spotify'), exe);
        assert.equal(platform.resolveCommand('Spotify.exe'), exe);
        assert.equal(platform.resolveCommand('zik'), cmd);
        assert.equal(platform.resolveCommand(exe), exe);
        assert.equal(platform.resolveCommand('vlc'), null);
    });
    withEnv({ JUKEBOX_PLATFORM: 'linux', PATH: `${a}:${b}` }, () => {
        assert.equal(platform.resolveCommand('Spotify'), null);
        assert.equal(platform.resolveCommand('Spotify.exe'), exe);
    });
});

test('a .cmd launcher starts through cmd.exe on Windows, quoted; an .exe as it is', () => {
    withEnv({ JUKEBOX_PLATFORM: 'win32', ComSpec: 'C:\\Windows\\system32\\cmd.exe' }, () => {
        assert.deepEqual(platform.spawnArgs('C:\\Apps\\My Player\\run.cmd', ['--uri', 'a "b"']), [
            'C:\\Windows\\system32\\cmd.exe',
            ['/d', '/s', '/c', '""C:\\Apps\\My Player\\run.cmd" "--uri" "a ""b""""'],
            { windowsVerbatimArguments: true },
        ]);
        assert.deepEqual(platform.spawnArgs('C:\\Apps\\Spotify.exe', ['x']), ['C:\\Apps\\Spotify.exe', ['x'], {}]);
    });
    withEnv({ JUKEBOX_PLATFORM: 'linux' }, () => assert.deepEqual(platform.spawnArgs('/opt/run.cmd', []), ['/opt/run.cmd', [], {}]));
});

// The CLI on the Windows path, through the fake helper.
const zik = (env, ...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'zik'), ...args], {
    encoding: 'utf8', env: { ...process.env, ...env },
});
const windows = (players = {}) => {
    const state = path.join(tmp('smtc'), 'state.json');
    fs.writeFileSync(state, JSON.stringify({ players }));
    return {
        JUKEBOX_PLATFORM: 'win32', APPDATA: tmp('roaming'), LOCALAPPDATA: tmp('local'),
        JUKEBOX_SMTC: path.join(__dirname, '..', 'smtc', 'fake.js'), FAKE_SMTC_STATE: state,
    };
};
const SONG = { state: 'playing', title: 'Song', artist: 'Band', album: 'LP', position: 12, duration: 245, shuffle: false, repeat: 'none', volume: 40 };

test('zik status and doctor run on Windows', () => {
    const env = windows({ 'Spotify.exe': SONG });
    const status = zik(env, 'status');
    assert.equal(status.status, 0, status.stderr);
    assert.match(status.stdout, /► Playing {2}Song — Band\n.*vol 40%.*\n.*\(Spotify\.exe\)/);
    assert.equal(zik(env, 'status', '--short').stdout, '► Song — Band\n');
    const doctor = zik(env, 'doctor');
    assert.equal(doctor.status, 0, doctor.stderr);
    assert.match(doctor.stdout, /helper .*fake\.js {2}\(version fake, protocol 1\)\nplayers Spotify\.exe/);
});

test('a paused player shows ‖, which the Windows console font has, and no volume when it has none', () => {
    const out = zik(windows({ 'Spotify.exe': { ...SONG, state: 'paused', volume: null } }), 'status');
    assert.equal(out.stdout, '‖ Paused  Song — Band\n   LP  0:12 / 4:05\n     (Spotify.exe)\n', out.stderr);
});

test('on Windows the Deezer commands, login and tray are refused by name', () => {
    const env = windows({ 'Spotify.exe': SONG });
    for (const [args, what] of [[['search', 'x'], 'Search'], [['playlists'], 'Listing playlists'], [['play-id', 'track', '3135556'], 'Playing an item by id'],
        [['login'], 'Logging a player in'], [['tray'], 'The tray icon']]) {
        const out = zik(env, ...args);
        assert.equal(out.status, 1);
        assert.equal(out.stderr, `zik: ${what} is not available on Windows yet: jukebox only drives the transport of a player there\n`);
    }
});

test('on Windows play with nothing running asks for a chosen player instead of starting deezer-tui', () => {
    const out = zik(windows(), 'play');
    assert.equal(out.status, 1);
    assert.match(out.stderr, /none is chosen to start: open one, then `zik player use <app id>`/);
    assert.match(zik(windows(), 'player', 'start').stderr, /none is chosen to start/);
});

test('player start takes any app with a launcher in the config', () => {
    const env = windows();
    const missing = zik(env, 'player', 'start', 'Spotify.exe');
    assert.match(missing.stderr, /or have launchers\.Spotify\.exe in /);
    fs.mkdirSync(path.join(env.APPDATA, 'jukebox'));
    fs.writeFileSync(path.join(env.APPDATA, 'jukebox', 'config.json'), JSON.stringify({ launchers: { 'Spotify.exe': process.execPath } }));
    const started = zik(env, 'player', 'start', 'Spotify.exe', '-e', '0');
    assert.equal(started.stdout, `started ${process.execPath}\n`, started.stderr);
});

test('an OS with no backend gets one clear line, and status --short nothing', () => {
    const out = zik({ JUKEBOX_PLATFORM: 'darwin' }, 'status');
    assert.equal(out.stderr, 'zik: darwin is not supported: jukebox drives players on Linux (MPRIS) and Windows only\n');
    const short = zik({ JUKEBOX_PLATFORM: 'darwin' }, 'status', '--short');
    assert.deepEqual([short.status, short.stdout, short.stderr], [0, '', '']);
});
