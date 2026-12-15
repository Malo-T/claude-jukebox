# Porting jukebox to Windows or macOS

jukebox runs on Linux only. The limit is MPRIS over D-Bus, not the desktop environment: GNOME, KDE,
XFCE and Sway all expose a session bus. This note records what a port would take, so nobody has to
redo the analysis. Nothing here was tried on Windows or macOS.

## What blocks

| Piece | File | Why it is Linux-only |
|-------|------|----------------------|
| MPRIS client | `lib/mpris.js` | `dbus-next` on the session bus, behind `lib/backend/` (status, control, volume, shuffle). A port adds a backend there. |
| Band | `hooks/backend.busctl.ts` | Shells out to `busctl --user` (GetAll, set-property, call, monitor), behind `hooks/backend.ts`. `busctl` ships with systemd. |
| Tray | `lib/tray.js` | StatusNotifierItem, only for the `deezer-tui` daemon. Also notes the track and queue for resume at each change. |
| Desktop player | `lib/services/deezer/desktop.js` | Targets the `deezer-linux` fork and its MPRIS patches (`OpenUri`, `Playlists`). |
| Daemon socket | `lib/services/deezer/tui.js` | Unix socket under `~/.config/deezer-tui/`. Whether `deezer-tui` runs on Windows or macOS is unchecked. |
| Paths | `config.js`, `browsers.js`, `tui.js` | XDG directories. Equivalents: `~/Library/Application Support` (macOS), `%APPDATA%` (Windows). |
| `PATH` lookup | `config.js` | Splits on `:` and tests the executable bit; Windows needs `;` and `.exe`/`.cmd`. |
| Login helpers | `login.js` | `xdg-open`, `xdg-mime`, `wl-paste`/`xclip`/`xsel`. |
| Browser detection | `browsers.js` | Reads `.desktop` files; Chromium profiles live elsewhere on other systems. |

## Options per OS

**Windows: feasible but partial.** SMTC (`GlobalSystemMediaTransportControlsSessionManager`) gives title,
artist, state, play/pause, next and previous for any app, through PowerShell/WinRT or a small native
module. It has no generic volume, `OpenUri`, `Raise` or `Quit`; shuffle and repeat depend on the app.

**macOS: hard.** No public API controls "the current player". MediaRemote is private, and I believe Apple
restricted it from macOS 15.4 (unverified). The fallbacks are AppleScript per app (Music, Spotify) or an
external tool such as `nowplaying-cli`, none covering volume, shuffle and repeat uniformly.

**The player matters more than the plugin.** Search, playing by id and listing playlists need a player
with `OpenUri` and a playlist list, as the `deezer-linux` fork has. The official Windows and macOS apps
have neither, so a port would keep search, basic control and the band, and lose `play-id` and `playlists`.

## Suggested order

1. Done: say "Linux only" in the README, stop `zik` with a clear message elsewhere, launch the MCP server with
   Node (`mcp/start.mjs`) instead of `sh`.
2. Done: `lib/backend/` holds the transport interface (`list`, `status`, `control`, `seek`, `setVolume`,
   `setShuffle`, `raise`, `quit`, `address`), with `lib/mpris.js` behind it on Linux.
3. Done: the band reaches the players through `hooks/backend.ts` (read, watch, send, set), with `busctl` behind
   it on Linux. On another OS it starts no process and stays empty until a transport exists there.
4. In progress: Windows through GSMTC, with a small Rust helper `jukebox-smtc.exe` called the way the band
   calls `busctl`. The plan, scope and steps are in [issue #8](https://github.com/Malo-T/claude-jukebox/issues/8).
   The GSMTC backend (`lib/backend/gsmtc.js`, `hooks/backend.smtc.ts`) talks to the helper through the protocol
   in `smtc/PROTOCOL.md`. `smtc/fake.js` plays the helper on Linux:
   `JUKEBOX_PLATFORM=win32 JUKEBOX_SMTC=$PWD/smtc/fake.js FAKE_SMTC_STATE=<state.json> zik status`.
   Left: the Rust helper, its download from the release, Windows paths and `PATH`, the CI release, a real test.
5. Leave macOS until there is a concrete use.
