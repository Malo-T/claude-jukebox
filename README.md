# jukebox

An audio player inside Claude Code: ask for music in plain language, use `/zik` for instant commands, or click the
player band above the prompt. It controls any player that speaks MPRIS, and does more with the players it supports.

![The player band above the prompt: buttons, animated icon, then paused](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/band.gif)

## What it does

- Ask in plain language, for example "play my UK Garage playlist" or "skip this one". Claude calls the MCP tools
  (`search`, `play`, `my_playlists`, `playback`, `set_volume`, `shuffle`, `status`).
  The plugin also ships a `music` agent on Haiku with only the jukebox tools, so Claude can hand such requests to
  a small model instead of answering them itself.
- Type `/zik` commands for instant control, such as `/zik next`, `/zik vol 40` or `/zik search -t album discovery`.
  They run without a model turn. Anything else after `/zik` goes straight to the `music` agent, for example
  `/zik mets ma playlist salsa en aléatoire`, and its answer shows in the transcript without waking the session's model.
- Read the player band above the prompt. It shows the current track, an animated icon and buttons for previous,
  play/pause, next, shuffle and repeat, and it redraws as soon as the track changes.

Support comes in two levels:

| Level   | What you get                                                                    | Players                                      |
|---------|---------------------------------------------------------------------------------|----------------------------------------------|
| Generic | status, play/pause, next/previous, seek, volume, shuffle                        | any MPRIS player (VLC, Spotify, mpv, ...)    |
| Service | the above, plus search, your playlists, playing an album, artist or track by id | deezer-tui and the Deezer desktop app        |

Generic control works with no setup. The service level depends on the streaming service and the app, and lives
under `lib/services/`. Browsers are left out of the generic level by default, so a pause never lands on a YouTube tab;
see [Per-machine file](#per-machine-file) to change that. The player band shows any of them too, unless you set its
`players` option to `supported`.

## Requirements

- Linux with a session bus. jukebox talks MPRIS over D-Bus and reads it with `busctl`, so `zik` stops with a message
  on Windows and macOS. Any desktop environment works (GNOME is only the one it was written on).
  [docs/other-platforms.md](docs/other-platforms.md) explains what porting would take.
- Node.js, for the MCP server and the `zik` CLI.
- A player. Any MPRIS player gives the generic level. For the service level, jukebox drives a Deezer player but does
  not include it:

| Player | What it is | Install |
|--------|------------|---------|
| [deezer-tui](#deezer-tui) | a Rust client with a background daemon that keeps playing when its window closes | its own README |
| [Desktop app](#desktop-app) | an unofficial fork of the Deezer app, with a window and a tray icon | built from source |

Search uses Deezer's public API and needs no login. The players sign in separately: see [Sign in](#sign-in).

## Quick start

1. Install the plugin:

   ```sh
   claude plugin marketplace add Malo-T/claude-jukebox
   claude plugin install jukebox@jukebox --scope user
   ```

2. Install a player: [deezer-tui](#deezer-tui) is the easiest to set up.
3. Run `/zik doctor` in Claude Code. It shows what is missing and where to get it.
4. Run `/zik player start`, then `/zik login`, and ask Claude to play something.

## Installation

The repository root is the plugin, so the two commands above install it. The MCP server installs its npm
dependencies on first start. Without a player, the plugin installs and its tools answer "No player is running",
except `play`, which starts the default one. Set a player up below, or run `zik doctor` afterwards.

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

`zik player start deezer-tui` launches the tray for you, and a second one exits at once. To start it at login instead,
save this as `~/.config/autostart/zik-tray.desktop` (adjust the path if `zik` is not in `~/.local/bin`):

```ini
[Desktop Entry]
Type=Application
Name=zik tray
Exec=sh -c 'exec "$HOME/.local/bin/zik" tray'
```

### Desktop app

The desktop app here is not the official Deezer app. It is a modified, unofficial fork,
[Malo-T/deezer-linux](https://github.com/Malo-T/deezer-linux) (branch `jukebox`), of the
unofficial Linux port [aunetx/deezer-linux](https://github.com/aunetx/deezer-linux). jukebox
needs that fork, not the upstream or its Flatpak, Snap and AppImage builds. The fork adds two MPRIS patches that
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

### The zik CLI

`zik` is optional: the plugin does not need it, and `/zik` covers the same commands inside Claude Code. From a clone:

```sh
npm install                               # MCP SDK, dbus-next
ln -s "$PWD/bin/zik" ~/.local/bin/zik
zik help                                  # every command (also in Claude Code: /zik help)
zik doctor                                # launcher found? player running? signed in?
zik player start [deezer-desktop|deezer-tui]   # launch a player (default: deezer-tui, as a background daemon)
zik player quit                                # close the active player (the deezer-tui daemon stops too)
zik tray                                  # tray icon while the deezer-tui daemon runs
```

### Sign in

`zik login [player]` signs a player in with your Deezer token, the `arl` cookie. It gives full access to the
account, so keep it out of logs, commits and chats. The token comes from the clipboard (`--clipboard`), a pipe or a
hidden prompt, never from the command line.

Run in a terminal with no argument, `zik login` is interactive. It lists the installed players (`spotify` and others
show as not available), asks which one, then how to log in: browser, pasted token or clipboard. In Claude Code,
`/zik login` asks the same questions as dialogs, and the token comes from the browser hand-over or the clipboard.

Options:

- `--open` opens the login page. For `deezer-desktop` with a registered `deezer://` handler, the browser hands the
  login to the app and nothing else is needed.
- Otherwise, and for `deezer-tui`, copy the "Ouvrir Deezer" link, then press Enter (in a terminal) or run
  `zik login <player> --clipboard`. The clipboard is read once and needs `wl-paste`, `xclip` or `xsel`.
  `deezer-tui` receives the token through its socket and saves it itself; `deezer-desktop` receives a
  `deezer://autolog/<token>` link.
- `--profile <id|name>` picks a Deezer Family profile.
- `--browser <command|default> [--browser-arg <arg>]… [--save-browser]` picks the browser for one `--open`, and
  `--save-browser` keeps it in the [config file](#per-machine-file). In interactive mode, the choices are the
  configured browser, the system default, a detected browser (from the `.desktop` files that handle `https`;
  Chromium-family browsers list their profiles by name) or a command you type.
- `--list` and `--browsers` print the players, and the configured and detected browsers with their profiles, as JSON
  for front ends.

### Start

`zik player start` runs the player's `start` command from the service registry. To use another launcher on one machine, set
it in the [config file](#per-machine-file). With `deezer-tui`, shuffle on starts a playlist, album or artist's top
tracks on a random item; shuffle off starts on the first. The client forks its daemon and exits, so `zik player start`
launches it without a terminal, and `deezer-tui` opens its interface only when you ask for it.

## Usage

| From       | Example                                                    |
|------------|------------------------------------------------------------|
| Prompt     | "passe au morceau suivant", "lance ma playlist UK Garage"   |
| `/zik`     | `/zik next`, `/zik vol 40`, `/zik seek 1:30`, `/zik search -t album discovery` |
| `/zik` + a sentence | `/zik play some jazz`, `/zik lance ma playlist UK Garage` |
| Shell      | `zik status`, `zik play-id artist 27 --top`                |

`seek` (also an MCP tool) takes seconds (`90`), a time (`1:30`) or a shift from the current position (`+10`, `-10`), and stays inside the
track.

`/zik` runs the CLI when the line is one of its commands with the arguments it takes: `/zik play` is the command,
`/zik play some jazz` a request. A request goes to the `music` agent on Haiku, which runs in the background; its
answer appears as a row that the session's model never reads. Each request starts a new agent with no memory of the
last one, so answer its questions with the full request (`/zik play Salsa selection`).

MCP tools: `status`, `playback`, `seek`, `set_volume`, `shuffle`, `search`,
`my_playlists`, `play`.

With no player running, `play` (`/zik play`, or the `playback` tool) launches the default one first: the player chosen
with `zik player use`, else deezer-tui. A player jukebox does not register needs `launchers.<id>` in the
[config file](#per-machine-file). The other actions never start a player.

`play` (and the play/pause toggle) resumes where you stopped when the player starts with nothing loaded: it replays
the last track and seeks back to its position. jukebox notes the track every time it reads the status, which
`zik pause`, `zik player quit`, `/zik status` and the MCP tools all do, in `~/.local/state/jukebox/last.json`
(`$XDG_STATE_HOME` moves it). A track left from the player's own window or the band buttons is only noted at the next
status read, and what you played on the Deezer website or another device is not read.

The plugin also draws the current track in the band above the prompt, with
⏮ ⏯ ⏭, shuffle and repeat buttons. It follows MPRIS signals, so it redraws
as soon as the track or a mode changes. Deezer ignores the repeat button on a
Flow or a mix. [Configuration](#plugin-options) covers its placement, buttons and width.

### Choosing the player, hiding the band

The band appears by itself when any MPRIS player has a track loaded, playing or paused, and goes away when the player
closes. Browsers are left out (see [Per-machine file](#per-machine-file)). With several players it shows the one that
plays, else the first with a track.

| Command                   | Effect                                                                            |
|---------------------------|-----------------------------------------------------------------------------------|
| `zik hide`                | hides the band                                                                    |
| `zik show`                | shows it again                                                                    |
| `zik player use <player>` | the band and every command drive this player (an id such as `deezer-tui`, or a bus name such as `vlc`) while it runs |
| `zik player use auto`     | back to the automatic choice                                                      |
| `zik player use`          | shows the chosen player and the running ones                                      |
| `zik player list`         | lists the players found on the bus                                                |
| `zik player show`         | brings the player's window up                                                     |
| `zik player start`, `zik player quit` | launch a player, close the active one                                 |

Commands about the player take the `player` prefix, the ones about the band do not. A mistyped command answers with
the closest ones.

The choice and the hidden flag live in `~/.local/state/jukebox/ui.json`. In Claude Code, `/zik player use`, `/zik hide` and
`/zik show` redraw the band at once; from a shell it follows at your next prompt.

### Playing icon

While a track plays, a small animated icon precedes the title, drawn with
braille dots so it stays narrow. It freezes in a low pose on pause. The `icon`
option of `/config` picks the style:

| Value               | Look                                              | Width   |
|---------------------|---------------------------------------------------|---------|
| `braille` (default) | three equalizer bars, `⣾⡀ ⣦⡄ ⣆⡆`                  | 2 cells |
| `mirror`            | bars growing from a middle line, `⢾⠰ ⠶⠶ ⡇⠶`       | 2 cells |
| `scroll`            | a history of amplitudes sliding left, `⣶⣆ ⣶⣠ ⣆⣴`  | 2 cells |
| `wave`              | a one-dot wave of random half-waves, `⠤⠊ ⠔⠑ ⠊⢂`  | 2 cells |
| `none`              | no icon, and no timer redrawing the band          | none    |

`/zik icons` opens a pane that shows every style moving next to a sample band,
with the current one marked. It animates while the pane stays open, and it
shrinks its spacing when the terminal is short. Adding a style means adding an
entry to `ICONS` in `hooks/band.tsx` and its name to the options
of `icon` in `.claude-plugin/plugin.json`.

## Configuration

Settings live in two places: the plugin options, and a JSON file for what depends on one machine.

### Plugin options

Open `/config` in Claude Code and pick `jukebox`:

| Option      | Values                                       | Default | Effect                                              |
|-------------|----------------------------------------------|---------|-----------------------------------------------------|
| `placement` | `left`, `center`, `right`                    | `right` | where the player sits in the band                   |
| `buttons`   | `left`, `right`                              | `left`  | side of the title for the buttons                   |
| `width`     | number of columns                            | `50`    | fixed width, longer titles are cut; capped at the terminal's width |
| `icon`      | `braille`, `mirror`, `scroll`, `wave`, `none` | `braille` | animated icon before the title, see [Playing icon](#playing-icon) |
| `players`   | `all`, `supported`                           | `all`   | `all` shows any MPRIS player with a track loaded; `supported` only the Deezer players |

### Per-machine file

`~/.config/jukebox/config.json`, or under `$XDG_CONFIG_HOME` when set. The file is optional. `zik login` creates it with mode 0600 when you save a browser.

```json
{
    "browser": ["google-chrome", "--profile-directory=Default"],
    "launchers": { "deezer-desktop": "/path/to/launcher" },
    "ignore": ["mpv*"]
}
```

| Key         | Value                                   | Effect                                                     |
|-------------|-----------------------------------------|------------------------------------------------------------|
| `browser`   | a command, or `[command, ...args]`      | opens the login page of `zik login --open` instead of the system default |
| `launchers` | `{ "<player id>": "<command>" }`        | replaces the player's default `start` command for `zik player start` |
| `generic`   | `false`                                 | drives only the registered players, ignoring other MPRIS players |
| `ignore`    | glob or list of globs on the bus name   | other MPRIS players to leave alone, on top of the browsers |
| `allow`     | glob or list of globs on the bus name   | lifts an ignore, for example `"firefox*"` to drive a web player |

The bus name is what follows `org.mpris.MediaPlayer2.`, which `busctl --user list | grep mpris` shows.
`JUKEBOX_PLAYER` also takes such a name, to force one player.
`zik doctor` checks each player's launcher (the configured one, else the default) and whether the player answers.

## Troubleshooting

Start with `zik doctor` (or `/zik doctor`): it checks each player's launcher and whether the player answers.

| Symptom | What to do |
|---------|------------|
| "No player is running" | `zik play` starts the default player; `zik player start` does the same by hand. `zik doctor` lists which are installed. |
| The band is empty | No player has a track loaded, or you ran `zik hide` (`zik show` brings it back), or the player is a browser (see [Per-machine file](#per-machine-file)). |
| A command reaches the wrong player | `zik player list` shows what is on the bus; `zik player use <player>` fixes the target. |
| `zik doctor` reports a player that is not signed in | `zik login <player>`, see [Sign in](#sign-in). |
| `zik` stops with a Linux-only message | You are not on Linux, see [Requirements](#requirements). |

## Contributing

What lives where:

| Path                         | Scope                                                       |
|------------------------------|-------------------------------------------------------------|
| `lib/mpris.js`               | any MPRIS player: status, play/pause, skip, volume, shuffle |
| `lib/generic.js`             | the players jukebox does not register, and which ones to ignore |
| `lib/prefs.js`               | the player chosen with `zik player use` and the hidden flag |
| `lib/player.js`              | picks the player, starts one on `play`, and exposes one API to `zik` and the MCP server |
| `lib/services/index.js`      | the list of services                                        |
| `lib/services/<service>/`    | a service: its catalogue search, its id format, the apps that play it |
| `bin/zik`                    | a CLI on top of `lib/player.js`, linked into `~/.local/bin` |
| `mcp/server.mjs`             | the MCP tools the model calls; `mcp/start.mjs` installs dependencies first |
| `hooks/`, `.claude-plugin/`  | the plugin (the repo root): `/zik` command, player band, manifest |

`lib/player.js` drives the player named by `JUKEBOX_PLAYER` (an id such as `deezer-tui`, or any MPRIS bus name).
Without it, it drives the one chosen with `zik player use` while it runs, else the one that is playing, else deezer-tui,
else the first player on the bus. Search and id checks go to the service of that player; with a generic player or none
running, search uses the first service.

A new service is a directory under `lib/services/` exporting `id`, `name`,
`search`, `isId` and `players`. Each player exports `id`, `bus`, `start`,
`play`, `myPlaylists` and `link`. Add the service to `lib/services/index.js`:
the band finds its players on the bus by itself.

### Demo gif

The gif at the top is simulated: no player runs. It lives on the orphan `assets` branch, so the history of `main`
stays free of binaries. `node assets/demo/band-gif.js` redraws it from the icon frames of `hooks/band.tsx` (needs
`google-chrome` and `ffmpeg`). To publish a new version, commit `assets/band.gif` on `assets`.
