// Tray icon for the deezer-tui daemon, which has none of its own: a
// StatusNotifierItem that exists exactly while its MPRIS bus name has an owner.
const path = require('path');
const dbus = require('dbus-next');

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

// Follows the daemon until `signal` aborts. `onChange(up)` is called on each transition.
async function run({ signal, onChange = () => { }, title = 'deezer-tui' } = {}) {
    const bus = dbus.sessionBus();
    const obj = await bus.getProxyObject('org.freedesktop.DBus', '/org/freedesktop/DBus');
    const dbusIface = obj.getInterface('org.freedesktop.DBus');

    // One tray per session: `zik player start` launches one each time, a second exits quietly.
    if (await bus.requestName(SINGLETON, 4) !== dbus.RequestNameReply.PRIMARY_OWNER) {
        bus.disconnect();
        return false;
    }

    let hide = null;
    let busy = Promise.resolve();
    const sync = up => {
        busy = busy.then(async () => {
            if (up === !!hide) return;
            if (up) hide = await show(title);
            else { hide(); hide = null; }
            onChange(up);
        }).catch(e => onChange(!!hide, e));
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
    if (hide) hide();
    bus.disconnect();
    return true;
}

module.exports = { run, WATCHED };
