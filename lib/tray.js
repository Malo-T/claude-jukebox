// Tray icon for the deezer-tui daemon, which has none of its own: a
// StatusNotifierItem that exists exactly while its MPRIS bus name has an owner.
// It also notes the track and the queue for `zik play` to resume, once per machine whatever the Claude sessions.
const path = require('path');
const dbus = require('dbus-next');
const mpris = require('./mpris');
const resume = require('./resume');
const tui = require('./services/deezer/tui');

const WATCHED = 'org.mpris.MediaPlayer2.deezer_tui';
const SINGLETON = 'org.jukebox.zik.tray';
const ICON_DIR = path.join(__dirname, '..', 'assets');
const ICON_NAME = 'zik-deezer-tui';
const ITEM_PATH = '/StatusNotifierItem';
const WATCHER = { name: 'org.kde.StatusNotifierWatcher', path: '/StatusNotifierWatcher', iface: 'org.kde.StatusNotifierWatcher' };

class Item extends dbus.interface.Interface {
    constructor(title) {
        super('org.kde.StatusNotifierItem');
        this.title = title;
    }
    get Category() { return 'ApplicationStatus'; }
    get Id() { return 'zik-deezer-tui'; }
    get Title() { return this.title; }
    get Status() { return 'Active'; }
    get IconName() { return ICON_NAME; }
    get IconThemePath() { return ICON_DIR; }
    get ItemIsMenu() { return false; }
    get Menu() { return '/NO_DBUSMENU'; }
    get ToolTip() { return [ICON_NAME, [], this.title, 'daemon (terminal client, not the desktop app)']; }
    Activate() { }
    SecondaryActivate() { }
    ContextMenu() { }
    Scroll() { }
}

Item.configureMembers({
    properties: {
        Category: { signature: 's', access: 'read' },
        Id: { signature: 's', access: 'read' },
        Title: { signature: 's', access: 'read' },
        Status: { signature: 's', access: 'read' },
        IconName: { signature: 's', access: 'read' },
        IconThemePath: { signature: 's', access: 'read' },
        ItemIsMenu: { signature: 'b', access: 'read' },
        Menu: { signature: 'o', access: 'read' },
        ToolTip: { signature: '(sa(iiay)ss)', access: 'read' },
    },
    methods: {
        Activate: { inSignature: 'ii' },
        SecondaryActivate: { inSignature: 'ii' },
        ContextMenu: { inSignature: 'ii' },
        Scroll: { inSignature: 'is' },
    },
});

// Puts the icon on the tray and returns a function that takes it off.
async function show(title) {
    const bus = dbus.sessionBus();
    const name = `org.kde.StatusNotifierItem-${process.pid}-1`;
    try {
        await bus.requestName(name, 0);
        bus.export(ITEM_PATH, new Item(title));
        const watcher = await bus.getProxyObject(WATCHER.name, WATCHER.path);
        await watcher.getInterface(WATCHER.iface).RegisterStatusNotifierItem(name);
    } catch (e) {
        bus.disconnect();
        throw e;
    }
    return () => bus.disconnect();
}

// Some seconds after a track change or a pause: the daemon has started the track by then, and a run of skips
// saves once. The work happens here, in the tray's own process, never on the way of a playback command.
const SAVE_DELAY_MS = 3000;

async function noteResume() {
    const s = await mpris.status('deezer_tui');
    resume.save({ ...s, link: tui.link(s) }, await tui.queue().catch(() => null));
}

// Calls `note` after the track changes or playback pauses; returns what stops it. The daemon may export its
// object a moment after it takes the name, so the first look is retried.
async function followTracks(bus, note, delayMs = SAVE_DELAY_MS) {
    let props;
    for (let i = 0; !props; i++) {
        try {
            props = (await bus.getProxyObject(WATCHED, '/org/mpris/MediaPlayer2')).getInterface('org.freedesktop.DBus.Properties');
        } catch (e) {
            if (i >= 10) throw e;
            await new Promise(r => setTimeout(r, 500));
        }
    }
    let timer = null;
    const onChange = (iface, changed) => {
        if (iface !== mpris.PLAYER) return;
        if (!('Metadata' in changed) && changed.PlaybackStatus?.value !== 'Paused') return;
        clearTimeout(timer);
        timer = setTimeout(() => Promise.resolve(note()).catch(() => { }), delayMs);
    };
    props.on('PropertiesChanged', onChange);
    return () => { clearTimeout(timer); props.off('PropertiesChanged', onChange); };
}

// Follows the daemon until `signal` aborts. `onChange(up)` is called on each transition.
async function run({ signal, onChange = () => { }, title = 'deezer-tui', note = noteResume, delayMs } = {}) {
    const bus = dbus.sessionBus();
    const obj = await bus.getProxyObject('org.freedesktop.DBus', '/org/freedesktop/DBus');
    const dbusIface = obj.getInterface('org.freedesktop.DBus');

    // One tray per session: `zik player start` launches one each time, a second exits quietly.
    if (await bus.requestName(SINGLETON, 4) !== dbus.RequestNameReply.PRIMARY_OWNER) {
        bus.disconnect();
        return false;
    }

    let hide = null;
    let unfollow = null;
    let isUp = false;
    let busy = Promise.resolve();
    // The notes do not depend on the icon: a desktop with no tray host still gets them.
    const sync = up => {
        busy = busy.then(async () => {
            if (up === isUp) return;
            isUp = up;
            if (up) {
                unfollow = await followTracks(bus, note, delayMs).catch(() => null);
                hide = await show(title);
            } else {
                if (unfollow) { unfollow(); unfollow = null; }
                if (hide) { hide(); hide = null; }
            }
            onChange(up);
        }).catch(e => onChange(isUp, e));
    };

    dbusIface.on('NameOwnerChanged', (name, _old, owner) => {
        if (name === WATCHED) sync(!!owner);
    });
    sync(await dbusIface.NameHasOwner(WATCHED));

    await new Promise(resolve => {
        if (signal.aborted) return resolve();
        signal.addEventListener('abort', resolve, { once: true });
    });
    await busy;
    if (unfollow) unfollow();
    if (hide) hide();
    bus.disconnect();
    return true;
}

module.exports = { run, followTracks, noteResume, WATCHED };
