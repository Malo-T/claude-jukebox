# claude-deezer

Drive the Deezer desktop app from Claude Code. Everything goes through MPRIS,
the D-Bus interface GNOME already uses for media keys:

- `deezer-linux/`, a clone of the fork
  [Malo-T/deezer-linux](https://github.com/Malo-T/deezer-linux) (branch
  `feat/mpris-open-uri`), ignored by this repository. Upstream
  [aunetx/deezer-linux](https://github.com/aunetx/deezer-linux) repackages the
  official Windows app for Linux and already exposes playback over MPRIS. The
  fork adds two patches:
  - `20-mpris-open-uri.patch`: `OpenUri` plays a deezer.com track, album,
    playlist or artist link;
  - `21-mpris-playlists.patch`: the MPRIS `Playlists` interface lists the
    user's playlists and plays one.
- `lib/player.js`, the MPRIS client, plus Deezer's public search API.
- `bin/dz`, a CLI on top of it, linked into `~/.local/bin`.
- `claude-plugin/`, a Claude Code plugin: MCP tools the model calls ("mets
  l'album Discovery de Daft Punk") and a `/dz` command that answers without a
  model turn.

## Why not deezer-lite-player

The `deezer-lite-player` snap wraps the website in Electron. Its media keys
called `window.dzPlayerControl.next()`, which the page never defines, and it
disabled Chromium's `HardwareMediaKeyHandling`, so no MPRIS player showed up.
deezer-linux is the official app, with offline downloads, and has 2 active
maintainers.

## Setup

```sh
brew install sevenzip                     # 7z, to unpack the Windows installer
cd deezer-linux && make patch-new         # downloads, patches, installs into app/
cd .. && npm install                      # MCP SDK, dbus-next
bin/deezer-native                         # or "Deezer (fork deezer-linux)" in the app grid
claude plugin marketplace add ~/workspace/perso/claude-deezer
claude plugin install deezer@claude-deezer --scope user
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

## Use

| From       | Example                                                    |
|------------|------------------------------------------------------------|
| Prompt     | "passe au morceau suivant", "lance ma playlist UK Garage"   |
| `/dz`      | `/dz next`, `/dz vol 40`, `/dz search -t album discovery`  |
| Shell      | `dz status`, `dz play-id artist 27 --top`                  |
| Any MPRIS  | `gdbus call ... Player.OpenUri https://www.deezer.com/album/302127` |

MCP tools: `deezer_status`, `deezer_playback`, `deezer_set_volume`,
`deezer_shuffle`, `deezer_search`, `deezer_my_playlists`, `deezer_play`.

The status line shows the current track through
`statusline/deezer-segment.sh`, called from `~/.claude/statusline/statusline.sh`.
Its ⏮ ▶ ⏭ icons are `dz://` links (Ctrl+click in Ptyxis). `bin/dz-url` handles
them over MPRIS and accepts only `prev`, `toggle` and `next`, since any page
can open a `dz://` link. To register it, copy `packaging/dz-url.desktop` into
`~/.local/share/applications/` and run
`xdg-mime default dz-url.desktop x-scheme-handler/dz`. Herdr catches
Ctrl-clicks itself and opens only HTTP(S) links, so it needs the plugin in
`herdr/`: `herdr plugin link ~/workspace/perso/claude-deezer/herdr`. Set
`DEEZER_SEGMENT_BUTTONS=0` to print the track without links.
