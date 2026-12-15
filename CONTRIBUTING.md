# Contributing

## What lives where

| Path                         | Scope                                                       |
|------------------------------|-------------------------------------------------------------|
| `lib/mpris.js`               | any MPRIS player: status, play/pause, skip, volume, shuffle |
| `lib/generic.js`             | the players jukebox does not register, and which ones to ignore |
| `lib/prefs.js`               | the player chosen with `zik player use` and the hidden flag |
| `lib/settings.js`            | the band settings of `zik config`: their values and their check |
| `lib/player.js`              | picks the player, starts one on `play`, and exposes one API to `zik` and the MCP server |
| `lib/services/index.js`      | the list of services                                        |
| `lib/services/<service>/`    | a service: its catalogue search, its id format, the apps that play it |
| `bin/zik`                    | a CLI on top of `lib/player.js`, linked into `~/.local/bin` |
| `mcp/server.mjs`             | the MCP tools the model calls; `mcp/start.mjs` installs dependencies first |
| `hooks/`, `.claude-plugin/`  | the plugin (the repo root): `/zik` command, player band, manifest |

The repository root is the plugin. The MCP server installs its npm dependencies on first start.

[work/](work/README.md) keeps the reasoning behind the code: architecture, decisions, pitfalls, notable fixes,
testing and measurements. Read it before changing the band, the player choice, resume or login.

`lib/player.js` drives the player named by `JUKEBOX_PLAYER` (an id such as `deezer-tui`, or any MPRIS bus name).
Without it, it drives the one chosen with `zik player use` while it runs, else the one that is playing, else
deezer-tui, else the first player on the bus. Search and id checks go to the service of that player; with a generic
player or none running, search uses the first service.

## Adding a streaming service

A new service is a directory under `lib/services/` exporting `id`, `name`, `search`, `isId` and `players`. Each
player exports `id`, `bus`, `start`, `play`, `myPlaylists` and `link`. Add the service to `lib/services/index.js`:
the band finds its players on the bus by itself.

## Adding a playing icon

Add an entry to `ICONS` in `hooks/visualizer.ts`, its name to the options of `icon` in `.claude-plugin/plugin.json` and
to `ICONS` in `lib/settings.js`. The `/zik config` pane lists it by itself.

## Adding a band setting

A setting is one entry in `SCHEMA` in `lib/settings.js` (its values and their check), one field in `BandSettings` in
`types/index.d.ts`, a line in `resolve()` in `hooks/band.tsx` (which applies it over the plugin option) and a row in
`hooks/panel.tsx`. Give it an option in `.claude-plugin/plugin.json` too, so the default is the plugin's.

## Adding a separator

Add its name to `SEPARATORS` and its case to `styleOf()` in `hooks/separators.ts`, then the name to `SEPARATORS` in
`lib/settings.js`, to the options of `separator` in `.claude-plugin/plugin.json` and to the table in
`docs/configuration.md`. `test/separator.test.mjs` fails when these disagree. A new kind of drawing (not a rule, a
tint, a space or a frame) goes in `withSeparator()` in `hooks/separator.tsx`.

## Images

The images in the README live on the orphan `assets` branch, so the history of `main` stays free of binaries. To
publish a new one, commit it on `assets` and link it by its raw URL.

Every image is simulated, except the two Claude Desktop ones (light and dark theme), which show the SVG band and are
not drawn by `build.js`. A feature change therefore means rerunning a script instead of recording a new session. `node assets/demo/build.js [scene...]` draws them into `assets/` (needs `google-chrome` and
`ffmpeg`): each scene in `build.js` is a fake session, and `render.js` draws it with the real icon frames of
`hooks/visualizer.ts`. `ICON=wave` picks another icon for `band.gif`. `config.gif` draws the `/zik config` pane, so
change `configLines()` in `build.js` when a row changes.
