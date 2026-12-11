# jukebox

Drive a local music player from Claude Code. Playback goes through MPRIS, the
D-Bus interface GNOME already uses for media keys, so one code path covers
every app. Search, playing an item by id and listing playlists differ per
streaming service and per app, and live under `lib/services/`.

Supported today: Deezer, through the desktop app or
[deezer-tui](https://github.com/Tatayoyoh/deezer-tui).

Linux only: MPRIS, the session bus and `busctl` have no equivalent on Windows or macOS,
and `zik` stops with a message there. Any desktop environment with a session bus works
(GNOME is only the one it was written on). [docs/other-platforms.md](docs/other-platforms.md)
explains what porting would take.

## Layout

| Path                         | Scope                                                       |
|------------------------------|-------------------------------------------------------------|
| `lib/mpris.js`               | any MPRIS player: status, play/pause, skip, volume, shuffle |
| `lib/player.js`              | picks the player and exposes one API to `zik` and the MCP server |
| `lib/services/index.js`      | the list of services                                        |
| `lib/services/<service>/`    | a service: its catalogue search, its id format, the apps that play it |
| `bin/zik`                    | a CLI on top of `lib/player.js`, linked into `~/.local/bin` |
| `mcp/server.mjs`             | the MCP tools the model calls; `mcp/start.mjs` installs dependencies first |
| `hooks/`, `.claude-plugin/`  | the plugin (the repo root): `/zik` command, player band, manifest |

`lib/player.js` drives the app named by `JUKEBOX_PLAYER` (`deezer-desktop`,
`deezer-tui`). Without it, it drives the one running, and the one playing when
several run (deezer-tui if none is playing). Search and id checks go to the service of that app; with no app
running, search uses the first service.

A new service is a directory under `lib/services/` exporting `id`, `name`,
`search`, `isId` and `players`. Each player exports `id`, `bus`, `start`,
`play`, `myPlaylists` and `link`. Add the service to `lib/services/index.js`
and the players' bus names to `BUSES` in `hooks/band.tsx`.

## Install

The repository root is the plugin, so two commands install it. The MCP server
installs its npm dependencies on first start.

```sh
claude plugin marketplace add Malo-T/claude-jukebox
claude plugin install jukebox@jukebox --scope user
```

The `zik` CLI is optional. From a clone:

```sh
npm install                               # MCP SDK, dbus-next
ln -s "$PWD/bin/zik" ~/.local/bin/zik
zik doctor                                # launcher found? player running? signed in?
zik start [deezer-desktop|deezer-tui]     # launch a player (default: deezer-tui, as a background daemon)
zik quit                                 # close the active player (the deezer-tui daemon stops too)
zik tray                                  # tray icon while the deezer-tui daemon runs
```

`zik login` alone, in a terminal, is interactive: it lists the installed players (`spotify` and others show as not
available), asks which one, then how to log in (browser, pasted token, clipboard). With the browser, it also asks which one opens the login page: the
configured one, the system default, a detected browser (from the `.desktop` files that handle `https`; Chromium-family
browsers offer their profiles by name) or a command you type, and offers to save the choice in the config file. In Claude Code, `/zik login` runs the same questions as dialogs (the token is never typed there: it comes from the
browser hand-over or the clipboard). `zik login --list` and `zik login --browsers` print the players, and the configured and detected browsers with their profiles, as JSON for such front ends. `--browser <command|default> [--browser-arg <arg>]… [--save-browser]` picks the browser for one `--open` (and keeps it in the config). `zik login [player]` signs a player in with your Deezer token (the `arl` cookie, a full-access
credential: keep it out of logs, commits and chats). The token comes from the clipboard
(`--clipboard`), a pipe, or a hidden prompt, never from the command line. `--open` opens the
login page. For `deezer-desktop`, when a `deezer://` handler is registered, that is all: the browser hands the login to the
app itself. Otherwise, and for `deezer-tui`, once you have copied the "Ouvrir Deezer" link, press Enter (in a terminal) or run
`zik login <player> --clipboard`, which reads the clipboard once (needs `wl-paste`, `xclip` or `xsel`). `deezer-tui` gets it through its socket and saves it itself;
`deezer-desktop` gets it as a `deezer://autolog/<token>` link. `--profile <id|name>` picks a
Deezer Family profile. To open the page in another browser than the system default, set
`{ "browser": "google-chrome" }` (or `["google-chrome", "--profile-directory=Profile 1"]`) in the config file below.

`zik start` runs the player's `start` command from the service registry. To use
another launcher on one machine, set it in `~/.config/jukebox/config.json`:
`{ "launchers": { "deezer-desktop": "/path/to/launcher" } }`.
With `deezer-tui`, shuffle on starts a playlist, album or artist's top tracks on a random item; shuffle off starts on the first.
`zik start` launches `deezer-tui` without a terminal: the client forks its daemon and exits, and `deezer-tui` itself
opens the interface when you want it.

Then set up at least one player below.

## Deezer

Search uses Deezer's public API, with no login.

### Desktop app

jukebox needs the fork [Malo-T/deezer-linux](https://github.com/Malo-T/deezer-linux),
branch `jukebox`, not the upstream [aunetx/deezer-linux](https://github.com/aunetx/deezer-linux)
or its Flatpak, Snap and AppImage builds. The fork adds two MPRIS patches that
jukebox relies on: `OpenUri` plays a deezer.com link, and the `Playlists`
interface lists the user's playlists. The branch also adds the `deezer-native`
launcher. It builds from source:

```sh
git clone -b jukebox https://github.com/Malo-T/deezer-linux.git
cd deezer-linux
make patch-new                                # downloads Deezer, patches it, installs into app/
ln -s "$PWD/local/deezer-native" ~/.local/bin/deezer-native
```

`local/README.md` in the fork covers the build requirements (`7z`), the
`deezer://` login handler and updating after an upstream release.

### deezer-tui

[Tatayoyoh/deezer-tui](https://github.com/Tatayoyoh/deezer-tui) is a Rust
client with a background daemon, released about once a month. Install it from
its README, start `deezer-tui` once and log in. The daemon keeps playing after
the window closes.

Its MPRIS server, `org.mpris.MediaPlayer2.deezer_tui`, handles play/pause,
skip, volume, shuffle and repeat. Its `OpenUri` does nothing and it has no
`Playlists` interface, so `lib/services/deezer/tui.js` sends those requests as
JSON lines to the daemon socket, `~/.config/deezer-tui/daemon.sock`
(`DEEZER_TUI_SOCKET` overrides it). A few things behave differently from the
desktop app:

- a track plays inside its album, so the rest of the album follows it;
- an artist's radio is a mix seeded from their top track;
- loading an album, playlist or artist replaces the detail page the TUI shows
  for that type;
- the daemon signals no shuffle or repeat change over D-Bus, so the band only
  picks up a change made in the TUI at the next track.

The daemon has no tray icon, unlike the desktop app. `zik tray` stays in the
foreground and shows one (a StatusNotifierItem, so GNOME needs the AppIndicator
extension) while `org.mpris.MediaPlayer2.deezer_tui` is on the bus, and removes
it when the daemon quits. The icon is the Deezer heart with a dark `>_` badge,
so it cannot be mistaken for the desktop app's, and the tooltip says
`deezer-tui`. It has no menu and ignores clicks.

`zik start deezer-tui` launches it for you (a second one exits at once). To start it at login instead, save this as `~/.config/autostart/zik-tray.desktop`
(adjust the path if `zik` is not in `~/.local/bin`):

```ini
[Desktop Entry]
Type=Application
Name=zik tray
Exec=sh -c 'exec "$HOME/.local/bin/zik" tray'
```

## Use

| From       | Example                                                    |
|------------|------------------------------------------------------------|
| Prompt     | "passe au morceau suivant", "lance ma playlist UK Garage"   |
| `/zik`     | `/zik next`, `/zik vol 40`, `/zik search -t album discovery` |
| Shell      | `zik status`, `zik play-id artist 27 --top`                |

MCP tools: `status`, `playback`, `set_volume`, `shuffle`, `search`,
`my_playlists`, `play`.

The plugin also draws the current track in the band above the prompt, with
⏮ ⏯ ⏭, shuffle and repeat buttons. It follows MPRIS signals, so it redraws
as soon as the track or a mode changes. `/config` sets where the player sits
(left, center, right), which side of the title the buttons go and its width.
Deezer ignores the repeat button on a Flow or a mix.

### Playing icon

While a track plays, a small animated icon precedes the title, drawn with
braille dots so it stays narrow. It freezes in a low pose on pause. The `icon`
option of `/config` picks the style:

| Value              | Look                                              | Width   |
|--------------------|---------------------------------------------------|---------|
| `braille` (default) | three equalizer bars, `⣾⡀ ⣦⡄ ⣆⡆`                  | 2 cells |
| `mirror`           | bars growing from a middle line, `⢾⠰ ⠶⠶ ⡇⠶`       | 2 cells |
| `scroll`           | a history of amplitudes sliding left, `⣶⣆ ⣶⣠ ⣆⣴`  | 2 cells |
| `wave`             | a one-dot wave of random half-waves, `⠤⠊ ⠔⠑ ⠊⢂`  | 2 cells |
| `none`             | no icon, and no timer redrawing the band          | none    |

`/zik icons` opens a pane that shows every style moving next to a sample band,
with the current one marked. It animates while the pane stays open, and it
shrinks its spacing when the terminal is short. Adding a style means adding an
entry to `ICONS` in `hooks/band.tsx` and its name to the options
of `icon` in `.claude-plugin/plugin.json`.
