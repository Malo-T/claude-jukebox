# Architecture

## The pieces

```
In a Claude Code session                          Outside Claude
  hooks/ (mod engine)                               zik        (bin/zik)
    /zik --> route.ts --> zik CLI                   zik tray   (one per machine)
                     +--> music agent (Haiku) --> MCP tools
    band <-- busctl monitor, busctl GetAll
    /zik config pane
  mcp/server.mjs <-- the model, the music agent

        zik CLI, MCP server
                |
          lib/player.js            picks the player, one API for both
           |            |
     lib/backend/       lib/services/<service>/
     transport of         +-- catalog.js   public catalogue API, no login
     any player, per OS   +-- desktop.js   deezer-linux fork: MPRIS, OpenUri and Playlists patches
           |              +-- tui.js       deezer-tui: MPRIS, JSON over its unix socket
     lib/mpris.js (Linux)
           |
     session D-Bus
```

Three front ends share `lib/player.js`: the `zik` CLI, the MCP server and, through the CLI, the `/zik` command. The
band is the exception: it talks to the bus itself with `busctl`, because starting node on every signal cost about
60 ms of CPU and 60 MB (see [analyses/band-performance.md](analyses/band-performance.md)). It still asks the CLI
which players to show (`zik player list --json`), so the browser filter and the `ignore`/`allow` rules live only in
`lib/generic.js`.

## Two levels of support

- Generic: any MPRIS player on the session bus (VLC, Spotify, Rhythmbox...). Status, play/pause, next, previous,
  seek, volume, shuffle, repeat. Browsers (`firefox*`, `chromium*`, `chrome*`) are left out unless allowed, so a pause
  never lands on a video tab. A player that also publishes `<name>.instance<pid>` (VLC) is kept once.
- Service: a player registered under `lib/services/`. Adds search, play by id, the user's playlists, login and a
  launcher. `status` returns `capabilities` (`transport`, plus `playlists` and `play`), so the model knows what to try.

The two Deezer players need different paths for what MPRIS lacks:

| Need | deezer-desktop (fork) | deezer-tui |
|------|-----------------------|------------|
| Play an item | MPRIS `OpenUri` with a deezer.com link (fork patch 20) | `OpenUri` is a no-op: socket commands `GetAlbumDetail` + `PlayFromAlbum`, and so on |
| List playlists | MPRIS `Playlists` interface (fork patch 21) | socket snapshot |
| Sign in | `deezer://autolog/<arl>` deep link | socket `Login` command |
| Signed-in state | unknown, guessed from the playlist count | read from the snapshot (`screen`, `user_name`) |
| Queue for resume | not exposed | snapshot `queue` and `queue_index` |

## How a command travels

`/zik pause` in a session: `hooks/zik.ts` gets the line, `hooks/route.ts` decides it is a CLI command, the hook runs
`node bin/zik pause` and prints its output without a model turn. `bin/zik` calls `lib/player.js`, which picks the
player (`JUKEBOX_PLAYER`, else the one set with `zik player use` while it runs, else the one playing, else
deezer-tui, else the first on the bus) and calls the transport backend of the OS, `lib/backend/index.js`. Its
header lists the interface (`list`, `status`, `control`, `seek`, `setVolume`, `setShuffle`, `raise`, `quit`,
`address`); Linux maps it to `lib/mpris.js`, any other OS gets a backend whose calls fail with a clear message. Each
MPRIS call opens its own bus connection through `session()`, which turns an unreachable bus into a failed call
instead of a crash. The services still call `lib/mpris.js` directly for what goes beyond the transport (`OpenUri`,
`Playlists`), since both Deezer players are Linux only.

`/zik put on some jazz` is not a command, so `hooks/ask.tsx` spawns the `jukebox:music` agent with the sentence. A
hook on `agent.report` takes the report and prints it as a `system` line; since the hook consumes it, the main
conversation is never woken. When the agent needs a choice it ends with `CHOICES: a | b`; the hook strips that line, opens a dialog and
spawns a new agent with the request plus the answer.

A request typed to Claude goes through the MCP tools: `status`, `playback`, `seek`, `set_volume`, `shuffle`, `search`,
`my_playlists`, `play`. The `music` agent (`agents/music.md`) has only these tools and runs on Haiku.

## How the band stays current

1. On `session.start`, `watch()` in `hooks/player.ts` starts the watcher of the OS through `hooks/backend.ts`,
   which picks the transport from `$.session.info().platform`. On Linux (`hooks/backend.busctl.ts`) it is one
   `busctl --user monitor` filtered on `PropertiesChanged` under `/org/mpris/MediaPlayer2` and on
   `NameOwnerChanged` for `org.mpris.MediaPlayer2.*`. Windows and macOS have no transport yet: the band stays
   empty and starts no process. `backend.ts` dispatches with a switch, since the engine lets `$` go only to a
   named function, never to an object's method.
2. `hooks/signals.ts` grades each line: a change of `Metadata`, `PlaybackStatus`, `Shuffle` or `LoopStatus` asks for
   a state read; `NameOwnerChanged` asks for a new player list; anything else (a `Position` tick) is ignored.
3. `drain()` runs one read at a time; signals that arrive meanwhile fold into one more read, the strongest level
   winning. A list read starts node (`zik player list`); a state read is one `busctl ... GetAll` per player on Linux.
   Commands and the shuffle and repeat writes go through the same transport.
4. The result goes into the atom `now` only if it differs from the last one, because each write redraws the band
   and makes the desktop buttons blink.
5. `hooks/band.tsx` draws `now` with `band.terminal.tsx` (text cells: terminal, VS Code, mobile) or
   `band.graphical.tsx` (SVG equalizer on Claude Desktop and VS Code, with SVG buttons on the desktop and glyph buttons on
   VS Code, picked by a `ButtonStyle`), chosen by `isGraphical(e)`. `glyphs.ts` holds the transport glyphs for every surface.
6. The animated icon in the terminal is a `Client` module (`hooks/glyph.tsx`) on the surface's own clock, so it
   never redraws the band.

`/clear` raises no `session.start` and may empty the atom: `retryWhenEmpty()` puts back the last read without starting
a process.

## Where state is kept

| File | Written by | Holds |
|------|-----------|-------|
| `~/.config/jukebox/config.json` | hand, `zik login --save-browser` | `launchers`, `browser`, `generic`, `ignore`, `allow` (mode 0600) |
| `~/.local/state/jukebox/ui.json` | `zik player use`, `zik hide`/`show`, `zik config` | chosen player, hidden flag, band settings |
| `~/.local/state/jukebox/last.json` | each status read, `zik tray` | last track, position, deezer-tui queue and its source playlist |
| `~/.config/deezer-tui/` | deezer-tui | its config (with the token), `daemon.sock` |

Every path is computed on each call, not at module load, so a test can point `XDG_CONFIG_HOME`, `XDG_STATE_HOME`
and `DEEZER_TUI_SOCKET` elsewhere (see [fixes.md](fixes.md), the fake-token incident).

## zik tray

deezer-tui runs as a daemon with no window and no tray icon. `zik tray` shows a StatusNotifierItem while
`org.mpris.MediaPlayer2.deezer_tui` has an owner, and notes the track and queue three seconds after each track
change or pause. It holds the bus name `org.jukebox.zik.tray`, so a second one exits at once: one per machine,
however many Claude sessions run. `zik player start deezer-tui` launches it, and so does the band the first time it
sees deezer-tui.

## Versions

`.claude-plugin/plugin.json`, `package.json` and `package-lock.json` carry the same version; `test/version.test.js`
fails otherwise. Claude Code updates an installed plugin only when the version changes, so bump it with every change
users should get.
