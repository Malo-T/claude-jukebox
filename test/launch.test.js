const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.XDG_CONFIG_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-launch-cfg-'));
process.env.XDG_STATE_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-launch-state-'));
const writeConfig = cfg => {
    fs.mkdirSync(path.join(process.env.XDG_CONFIG_HOME, 'jukebox'), { recursive: true });
    fs.writeFileSync(path.join(process.env.XDG_CONFIG_HOME, 'jukebox', 'config.json'), JSON.stringify(cfg));
};

// A fake session bus, and a spawn that starts nothing but makes deezer-tui appear on the bus.
const bus = { names: [], controls: [], spawned: [], appears: 'deezer_tui' };
const childProcess = require('child_process');
childProcess.spawn = (file, args) => {
    bus.spawned.push([file, ...args]);
    if (path.basename(file) === 'node' && !args.includes('tray')) bus.names.push(bus.appears);
    return { unref() { } };
};
const mprisPath = require.resolve('../lib/mpris');
const real = require(mprisPath);
require.cache[mprisPath].exports = {
    ...real,
    list: async () => bus.names,
    running: async names => names.filter(n => bus.names.includes(n)),
    status: async () => ({ playing: false, title: 'a track', state: 'paused' }),
    control: async (name, action) => {
        if (!bus.names.includes(name)) throw new real.PlayerOffline(`no MPRIS player named ${name} on the session bus`);
        bus.controls.push([name, action]);
    },
};
const player = require('../lib/player');

test.beforeEach(() => {
    Object.assign(bus, { names: [], controls: [], spawned: [], appears: 'deezer_tui' });
    writeConfig({ launchers: { 'deezer-tui': 'node' } });
    fs.rmSync(path.join(process.env.XDG_STATE_HOME, 'jukebox'), { recursive: true, force: true });
    delete process.env.JUKEBOX_PLAYER;
});

test('play with no player running starts the default one, then plays', async () => {
    await player.control('play');
    assert.equal(bus.spawned.length, 2); // the player, then its tray
    assert.deepEqual(bus.controls, [['deezer_tui', 'play']]);
});

test('play starts the player chosen with use, not deezer-tui', async () => {
    writeConfig({ launchers: { 'deezer-desktop': 'node' } });
    await player.use('deezer-desktop');
    bus.appears = 'deezer';
    await player.control('play');
    assert.deepEqual(bus.controls, [['deezer', 'play']]);
});

test('play does not start anything when a player already runs', async () => {
    bus.names = ['deezer_tui'];
    await player.control('play');
    assert.deepEqual(bus.spawned, []);
});

test('other actions never start a player', async () => {
    for (const action of ['pause', 'next', 'prev', 'toggle']) {
        await assert.rejects(player.control(action), /No player is running/);
    }
    assert.deepEqual(bus.spawned, []);
});

test('a chosen player without a launcher is reported, not guessed', async () => {
    bus.names = [];
    process.env.JUKEBOX_PLAYER = 'vlc';
    await assert.rejects(player.control('play'), /no launcher for vlc: set launchers\.vlc/);
});

test('an unknown command is refused with the command it looks like', () => {
    const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'zik'), ...args], { encoding: 'utf8' });
    assert.match(run('start').stderr, /unknown command start\. Did you mean zik player start\?/);
    assert.match(run('stauts').stderr, /Did you mean zik status\?/);
    assert.match(run('nonsense').stderr, /unknown command nonsense\. Run zik alone for the list/);
    assert.equal(run('start').status, 2);
});

test('help, --help and -h print the usage and succeed', () => {
    const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'zik'), ...args], { encoding: 'utf8' });
    for (const flag of ['help', '--help', '-h']) {
        const out = run(flag);
        assert.equal(out.status, 0);
        assert.match(out.stdout, /^usage: zik <command>/);
    }
});
