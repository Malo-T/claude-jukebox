# Testing

## Automated

```sh
npm test                 # node --test: 85 tests at 0.17.1, about 2 s, no player needed
claude plugin test .     # engine tests of the hooks: hooks/*.test.tsx
```

| File | Covers |
|------|--------|
| `test/tui.test.js` | deezer-tui over a fake daemon socket: replaying the loaded album, playing another one, reading and restoring the queue |
| `test/resume.test.js` | what `last.json` keeps, playlist and queue restore, sorted playlists, a playlist that lost the track, `seek` parsing |
| `test/generic.test.js` | the generic players: browser filter, `ignore`, `allow`, `generic: false`, and which player wins when several run |
| `test/launch.test.js` | `play` starting the default or chosen player (fake bus, fake `spawn`), other actions starting nothing, unknown-command suggestions |
| `test/login.test.js` | token parsing, login to a fake daemon (Family profiles, errors that must not echo the token) and a fake launcher, browser detection |
| `test/prefs.test.js`, `test/settings.test.js` | `ui.json`: `zik player use` (and `JUKEBOX_PLAYER` winning over it), hidden flag, band settings and their check |
| `test/route.test.mjs` | which `/zik` lines go to the CLI and which to the agent (imports the `.ts` file; Node strips the types) |
| `test/signals.test.mjs` | which bus signals trigger a state read, a list read or nothing |
| `test/separator.test.mjs`, `test/desktop.test.mjs` | lists kept in step across `lib/settings.js`, `hooks/`, `plugin.json` and the docs |
| `test/pad.test.mjs` | terminal button padding |
| `test/mcp.test.mjs` | the real MCP server with no session bus: its tools match the music agent's list, a call with no player fails cleanly and the server stays up, bad arguments are refused |
| `test/version.test.js` | the three version fields agree |
| `hooks/band.test.tsx`, `hooks/player.test.tsx` | the five buttons on each surface (SVG on desktop), the desktop settings pane, and a burst of signals costing one list and folded reads |

Not covered: `lib/mpris.js` against a real bus, `lib/tray.js` (its track following was checked by hand on a private
bus), the dialogs of `/zik login` and the agent flow of `/zik <sentence>`.

## Trying things by hand

- MCP without Claude: `test/mcp.test.mjs` shows how to drive the server with the SDK's client. By hand, pipe
  `initialize`, `notifications/initialized`, then `tools/call` as JSON-RPC lines into `node mcp/server.mjs`, with a
  `sleep` at the end to keep stdin open.
- A plugin working copy in a terminal session: `claude --plugin-dir .` from the repository root. On Claude Desktop,
  see the `CLAUDE_CODE_PLUGIN_DIRS` note in [pitfalls.md](pitfalls.md).
- Bus signals: `busctl --user monitor --match "type='signal',member='PropertiesChanged',path='/org/mpris/MediaPlayer2'"`.
- Without touching a real player: set `XDG_CONFIG_HOME`, `XDG_STATE_HOME` and `DEEZER_TUI_SOCKET` to a temporary
  directory and empty `PATH`. A private bus (`dbus-run-session -- sh`) keeps a fake player away from the bands of the
  sessions already open; `bench/fake-player.cjs` is such a fake.
- Forcing a player: `JUKEBOX_PLAYER=deezer-tui zik status`, or any MPRIS bus name such as `vlc`.

## Never tried for real

Each item works against fakes or was checked by reading the code, and was never seen with a real player or session.

- `zik login` for deezer-tui with a real token, end to end. (The desktop sign-in through the browser was tried.)
- Firefox profiles (`-P`) for `zik login --open`.
- Restoring a deezer-tui queue or playlist after a restart. Reading the queue from the real daemon was checked.
- After 0.16.2: the icon restarting on pause then play, and the band following a track change on deezer-tui.
- The `/zik <sentence>` flow in a live session: the agent spawn from a command, the report consumed without waking the
  session, the choice dialog.
- Resuming with the desktop app.
- `zik player start` with a custom `launchers.<id>`, and a `zik player use` target that is not running.
- `play-id track` on the desktop app.
- Two players playing at once (for example VLC and deezer-tui): the band's choice and the commands'.
- Delegation to the `music` agent by Claude without naming it, and whether it really runs on Haiku.
- Anything on Windows or macOS.
