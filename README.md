# claude-deezer

Drive a local Deezer player from Claude Code. Three parts share one Unix socket:

- `player/`, a fork of the `deezer-lite-player` snap (Electron, Apache 2.0). It
  re-enables Chromium's media-key handling, so GNOME sees the player over MPRIS
  and the keyboard media keys work again, and it listens on
  `$XDG_RUNTIME_DIR/claude-deezer.sock`.
- `bin/dz`, a CLI on that socket, linked into `~/.local/bin`.
- `claude-plugin/`, a Claude Code plugin: MCP tools the model calls ("mets
  l'album Discovery de Daft Punk") and a `/dz` command that answers without a
  model turn.

## Why a fork

The snap's media keys called `window.dzPlayerControl.next()`, which the page
never defines, and the app started Chromium with
`--disable-features=HardwareMediaKeyHandling`, which removes the MPRIS player
GNOME routes media keys to. Its tray menu worked because it called
`dzPlayer.control.nextSong()` directly.

## Setup

```sh
cd player && npm install          # Electron
cd .. && npm install              # MCP SDK
bin/claude-deezer                 # or "Deezer (claude-deezer)" in the app grid
claude plugin marketplace add ~/workspace/perso/claude-deezer
claude plugin install deezer@claude-deezer --scope user
```

The player keeps its session under `~/.config/claude-deezer-player`. Log in once
in its window, or copy the snap's profile from
`~/snap/deezer-lite-player/<rev>/.config/Electron`.

It runs with `--no-sandbox`, as upstream did: Ubuntu blocks Chromium's
unprivileged sandbox unless `chrome-sandbox` is setuid root.

## Use

| From       | Example                                                    |
|------------|------------------------------------------------------------|
| Prompt     | "passe au morceau suivant", "lance ma playlist UK Garage"   |
| `/dz`      | `/dz next`, `/dz vol 40`, `/dz search -t album discovery`  |
| Shell      | `dz status`, `dz play-id artist 27`                        |

MCP tools: `deezer_status`, `deezer_playback`, `deezer_set_volume`,
`deezer_shuffle`, `deezer_search`, `deezer_my_playlists`, `deezer_play`.

The status line shows the current track through
`statusline/deezer-segment.sh`, called from `~/.claude/statusline/statusline.sh`.

## Socket protocol

One JSON object per line, `{"cmd": "...", "args": {...}}`, answered by
`{"ok": true, "data": ...}` or `{"ok": false, "error": "..."}`. Each command runs
a fixed snippet against the page's `dzPlayer` object; arguments are validated,
never evaluated. Search goes through the public `api.deezer.com`, the user's
playlists through the page's own `gw-light.php` session.
