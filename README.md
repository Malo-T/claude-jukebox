# claude-deezer

Drive a Deezer player from Claude Code: the desktop app, or
[deezer-tui](https://github.com/Tatayoyoh/deezer-tui) in a terminal. Playback
goes through MPRIS, the D-Bus interface GNOME already uses for media keys.

## Layout

The code splits into what works with any player and what each app needs.

| Path                            | Scope                                                     |
|---------------------------------|-----------------------------------------------------------|
| `lib/mpris.js`                  | any MPRIS player: status, play/pause, skip, volume, shuffle |
| `lib/catalog.js`                | Deezer's public search API, no login                      |
| `lib/players/deezer-desktop.js` | plays an item with `OpenUri`, lists playlists over MPRIS  |
| `lib/players/deezer-tui.js`     | plays an item and lists playlists over the daemon socket  |
| `lib/player.js`                 | picks the player and exposes one API to `dz` and the MCP server |
| `bin/dz`                        | a CLI on top of `lib/player.js`, linked into `~/.local/bin` |
| `claude-plugin/`                | MCP tools the model calls ("mets l'album Discovery de Daft Punk"), a `/dz` command that answers without a model turn, the player band |

`lib/player.js` drives the player named by `DZ_PLAYER` (`deezer-desktop` or
`deezer-tui`). Without it, it drives the one running, and the one playing when
both run. The band above the prompt applies the same rule on its own and sends
its buttons to the player it shows. A new app needs a module under
`lib/players/` with `bus`, `play` and `myPlaylists`, plus its bus name in
`BUSES` in `claude-plugin/hooks/band.tsx`.

## Install

```sh
npm install                               # MCP SDK, dbus-next
claude plugin marketplace add ~/workspace/perso/claude-deezer
claude plugin install deezer@claude-deezer --scope user
```

Then set up one of the two players below, or both.

## Deezer desktop

`deezer-linux/` is a clone of the fork
  [Malo-T/deezer-linux](https://github.com/Malo-T/deezer-linux) (branch
  `feat/mpris-open-uri`), ignored by this repository. Upstream
  [aunetx/deezer-linux](https://github.com/aunetx/deezer-linux) repackages the
  official Windows app for Linux and already exposes playback over MPRIS. The
  fork adds two patches:
  - `20-mpris-open-uri.patch`: `OpenUri` plays a deezer.com track, album,
    playlist or artist link;
  - `21-mpris-playlists.patch`: the MPRIS `Playlists` interface lists the
    user's playlists and plays one.

### Why not deezer-lite-player

The `deezer-lite-player` snap wraps the website in Electron. Its media keys
called `window.dzPlayerControl.next()`, which the page never defines, and it
disabled Chromium's `HardwareMediaKeyHandling`, so no MPRIS player showed up.
deezer-linux is the official app, with offline downloads, and has 2 active
maintainers.

### Setup

```sh
brew install sevenzip                     # 7z, to unpack the Windows installer
cd deezer-linux && make patch-new         # downloads, patches, installs into app/
bin/deezer-native                         # or "Deezer (fork deezer-linux)" in the app grid
```

`packaging/dev.aunetx.deezer.desktop` registers the app as the `deezer://`
handler, which the login flow needs: copy it into
`~/.local/share/applications/` and run
`xdg-mime default dev.aunetx.deezer.desktop x-scheme-handler/deezer`. The file
name matches the app's `desktopName`, so the dock groups its window under the
launcher instead of showing a second icon. If
the browser does not hand the link over, copy the "Ouvrir Deezer" link and run
`bin/deezer-native "$(wl-paste)"`.

The app runs with `--no-sandbox`: Ubuntu blocks Chromium's unprivileged
sandbox unless `chrome-sandbox` is setuid root.

## deezer-tui

[Tatayoyoh/deezer-tui](https://github.com/Tatayoyoh/deezer-tui) is a Rust
client with a background daemon, released about once a month. Install it from
its README, start `deezer-tui` once and log in. The daemon keeps playing after
the window closes.

Its MPRIS server, `org.mpris.MediaPlayer2.deezer_tui`, handles play/pause,
skip, volume, shuffle and repeat. Its `OpenUri` does nothing and it has no
`Playlists` interface, so `lib/players/deezer-tui.js` sends those requests as
JSON lines to the daemon socket, `~/.config/deezer-tui/daemon.sock`
(`DEEZER_TUI_SOCKET` overrides it). A few things behave differently from the
desktop app:

- a track plays inside its album, so the rest of the album follows it;
- an artist's radio is a mix seeded from their top track;
- loading an album, playlist or artist replaces the detail page the TUI shows
  for that type;
- the daemon signals no shuffle or repeat change over D-Bus, so the band only
  picks up a change made in the TUI at the next track.

## Use

| From       | Example                                                    |
|------------|------------------------------------------------------------|
| Prompt     | "passe au morceau suivant", "lance ma playlist UK Garage"   |
| `/dz`      | `/dz next`, `/dz vol 40`, `/dz search -t album discovery`  |
| Shell      | `dz status`, `dz play-id artist 27 --top`                  |
| Any MPRIS  | `gdbus call ... Player.OpenUri https://www.deezer.com/album/302127` (desktop app) |

MCP tools: `deezer_status`, `deezer_playback`, `deezer_set_volume`,
`deezer_shuffle`, `deezer_search`, `deezer_my_playlists`, `deezer_play`.

The plugin also draws the current track in the band above the prompt, with
⏮ ⏯ ⏭, shuffle and repeat buttons. It follows MPRIS signals, so it redraws
as soon as the track or a mode changes. `/config` sets where the player sits
(left, center, right), which side of the title the buttons go and its width.
Deezer ignores the repeat button on a Flow or a mix.
