const path = require('path'),
    Datastore = require('nedb-promises'),
    { Window } = require('./utils/window'),
    { startControlServer } = require('./control'),
    electron = require('electron'),
    { app, Menu, Tray, session } = electron,
    trayicon = path.join(__dirname, 'assets', 'dist_icon.png');
process.env.userAgent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/98.0.5143.21';

let cfgId, url, win, tray, db = Datastore.create({ filename: `${app.getPath('userData')}/deezer_data.db`, autoload: true });

let singleton = null

async function createWin() {
    session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
        details.requestHeaders['User-Agent'] = process.env.userAgent;
        callback({ cancel: false, requestHeaders: details.requestHeaders });
    });

    try {
        let data = await loadDatabase();
        if (data) {
            url = data.loadURL;
            cfgId = data._id;
            if (url.indexOf("deezer.com") < 0) url = undefined;
        }
        tray = new Tray(trayicon);
        win = new Window(app, url, electron.screen.getPrimaryDisplay().workAreaSize);
        singleton = win;
        startControlServer(() => win);
        win.once('ready-to-show', () => {
            update_tray();
        });
    } catch (err) {
        console.warn("Startup error:", err.message);
    }
}

// Media keys go through MPRIS, which Chromium exposes from the page's Media Session.

function playerCall(js, label) {
    if (win && !win.isDestroyed()) {
        win.webContents.executeJavaScript(js).catch(err => console.error(`Tray ${label} Error:`, err));
    }
}

function update_tray() {
    let model = [{
        label: "[ Controls ]",
        enabled: false
    }, {
        label: "Play/Pause",
        click: () => playerCall("dzPlayer.control.togglePause();", "Play/Pause")
    }, {
        label: "Next",
        click: () => playerCall("dzPlayer.control.nextSong();", "Next")
    }, {
        label: "Previous",
        click: () => playerCall("dzPlayer.control.prevSong();", "Prev")
    }, {
        label: "[ APP ]",
        enabled: false
    }, {
        label: "Show Window",
        click: () => {
            if (win && !win.isVisible() && !win.isDestroyed()) {
                win.show();
                win.focus();
            }
        }
    }, {
        label: "Quit",
        click: () => {
            saveData();
            win.destroy();
            app.quit();
        }
    }];

    tray.on("click", () => {
        if (!win || win.isDestroyed()) return;

        if (win.isVisible()) {
            win.hide();
        } else {
            win.show();
            win.focus();
        }
    });

    tray.setContextMenu(Menu.buildFromTemplate(model));
}

const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
    app.quit()
} else {
    // Upstream disabled HardwareMediaKeyHandling here, which removed the MPRIS player.
    app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder,WebRTC-H264WithOpenH264FFmpeg');
    app.commandLine.appendSwitch('disable-software-rasterizer');
    app.commandLine.appendSwitch('enable-gpu-rasterization');
    app.commandLine.appendSwitch('enable-zero-copy');
    app.commandLine.appendSwitch('enable-native-gpu-memory-buffers');
    app.commandLine.appendSwitch('ignore-gpu-blacklist');
    app.commandLine.appendSwitch('disable-gpu-vsync');
    app.commandLine.appendSwitch('enable-low-end-device-mode');
    app.commandLine.appendSwitch('force-color-profile', 'srgb');
    app.commandLine.appendSwitch('disable-background-timer-throttling');
    app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

    app.on('second-instance', () => {
        if (singleton) {
            if (singleton.isMinimized() || !singleton.isVisible()) singleton.restore()
            singleton.focus()
        }
    })
    app.on('ready', createWin)
}

app.on('browser-window-created', (e, window) => {
    window.setMenuBarVisibility(false);
})

let saveTimeout;
async function saveData() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(async () => {
        if (cfgId) {
            await db.update({ _id: cfgId }, { $set: { loadURL: win.webContents.getURL() } });
        } else {
            await db.insert({ loadURL: win.webContents.getURL() });
        }
    }, 1000);
}

let cachedData = null;

async function loadDatabase() {
    if (!cachedData) {
        cachedData = await db.findOne({});
    }
    return cachedData;
}
