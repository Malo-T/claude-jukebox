# jukebox-smtc protocol

`jukebox-smtc.exe` drives the Windows media sessions (GSMTC, `GlobalSystemMediaTransportControlsSessionManager`) for
`lib/backend/gsmtc.js` and the band (`hooks/backend.smtc.ts`). Each call is one process: arguments in, one JSON
document on stdout, exit code 0. `watch` alone keeps running and prints one JSON document per line.

A player is named by its GSMTC `SourceAppUserModelId` (`Spotify.exe`, `Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic`).

## Commands

| Command | Output |
|---|---|
| `version` | `{"version":"0.18.0","protocol":1}` |
| `list` | `{"players":[{"id":"Spotify.exe"}]}`, every session, current one first |
| `status <id>` | see below |
| `control <id> toggle\|play\|pause\|next\|prev` | `{}` |
| `seek <id> <seconds>` | `{}` |
| `shuffle <id> on\|off\|toggle` | `{"shuffle":true}` |
| `repeat <id> none\|track\|playlist` | `{"repeat":"track"}` |
| `volume <id> <0-100>` | `{"volume":40}`, the app's audio session in the Windows mixer |
| `watch` | one line per change: `{"event":"players"}` when a session comes or goes, `{"event":"state","id":"…"}` when its track, playback state, shuffle or repeat change. No line for timeline (position) updates. |

`status` answers:

```json
{"state":"playing","title":"…","artist":"…","album":"…","position":12,"duration":245,
 "shuffle":false,"repeat":"none","volume":40}
```

`state` is `playing`, `paused` or `stopped`. Times are whole seconds. `shuffle`, `repeat` and `volume` are `null` when
the app does not expose them; `title` is `null` with nothing loaded.

## Errors

Exit code 1 and `{"error":{"code":"…","message":"…"}}` on stdout. Codes: `offline` (no session with that id),
`unsupported` (the app refuses the action, e.g. shuffle), `usage` (bad arguments), `failed` (anything else).

## Versions

`protocol` changes only when a command or field changes meaning. The exe ships as an asset of the GitHub release of
the plugin version it belongs to; `lib/backend/gsmtc.js` refuses a helper whose `protocol` differs from its own.

## Build

The helper is a Rust crate in this directory (`src/main.rs`, `src/lib.rs`). From Linux, with `mingw-w64` and the
`x86_64-pc-windows-gnu` target of rustup:

    cargo build --release --target x86_64-pc-windows-gnu   # target/x86_64-pc-windows-gnu/release/jukebox-smtc.exe
    cargo test --lib                                         # the parts that run on any OS

`version` reports the version of `.claude-plugin/plugin.json`, read at build time (`build.rs`).
