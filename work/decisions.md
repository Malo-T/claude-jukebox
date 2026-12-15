# Decisions

Each entry gives the choice, the reason, and what was set aside.

## Scope and layering

### MPRIS as the common layer

The project started as a Deezer remote with a client per app. After a demo, a colleague pointed out that MPRIS already
is the API every Linux player shares, and 0.11.0 was reshaped around that: any MPRIS player gets transport control,
and `lib/services/` adds search, play by id, playlists and login where a player supports them. A client per player
would have locked out VLC, Spotify and the rest.

### Browsers left out of the generic mode

Without a filter, a pause could land on a YouTube tab. `ignore` and `allow` in the config adjust the list. Before
0.11.0 jukebox did the opposite and only drove the buses it knew, which was safe but blind to every other player.

### Linux only for now

MPRIS over D-Bus is the blocker, not the desktop environment. [docs/other-platforms.md](../docs/other-platforms.md)
holds the port analysis. Windows (SMTC) looks feasible with fewer features. macOS waits: no public API controls the
current player, and the private MediaRemote framework is reported locked down since macOS 15.4 (not verified).

### Windows through a helper executable (in progress)

Node cannot reach GSMTC, which is WinRT. A small Rust program, `jukebox-smtc.exe`, does it the way `busctl` does on
Linux: one process per call, JSON out, plus a `watch` mode for the band (`smtc/PROTOCOL.md`). PowerShell was ruled
out at about a second per call, a native Node addon for its per-Node-version builds. The exe is not committed: users
clone the repository at install, so it would weigh on every install, Linux included. It ships as an asset of the
GitHub release of the same plugin version, built by CI on `windows-latest` when a push to `main` changes the version.
Version 1 is transport only (status, play/pause, next, previous, seek, shuffle, repeat, the app's own volume in the
Windows mixer), the generic mode of Linux; search and playlists need a service. The band picks its backend from the
`backend` and `helper` fields of `zik player list --json`, so the CLI stays the one place that decides.

### The deezer-linux fork in its own repository

jukebox needs only the fork's MPRIS patches, so the launcher and desktop entry moved to the fork (`3a4b647`).

### The repository root as the plugin

Since `c725fa5` installing takes two commands, `claude plugin marketplace add` then `claude plugin install`, with no
subdirectory to point at.

## Choosing and starting a player

### Which player a command drives

`JUKEBOX_PLAYER` first, then the player set with `zik player use` while it runs, then the one playing, then deezer-tui,
then the first on the bus. deezer-tui wins over the desktop app when both run and neither plays (`c5c7ccd`); the commit
gives no reason beyond making deezer-tui the default. Still open: with two players playing, the first one found wins,
not the last one used.

### Only `play` starts a player

With none running, `play` launches `JUKEBOX_PLAYER`, else the player set with `zik player use`, else deezer-tui, and
waits up to 15 s for it to appear on the bus. `pause`, `next`, `prev` and `toggle` start nothing, so a stray command
never opens an app. Whether `toggle` should start one too is still open.

### One launcher per player

Each registered player declares its `start` command, and `launchers.<id>` in the config replaces it on a given
machine. A single `JUKEBOX_COMMAND` stopped making sense once there were two players.

### deezer-tui as a background daemon

`b522853` started deezer-tui inside a terminal window; `a26e7c9` replaced that the same day with a daemon and no
terminal. Since `2623865` it starts on a random item with shuffle on.

## Commands

### `<cli> <target> <action>`

Player commands live under `zik player show|use|list|start|quit`, the way docker groups its commands. The band gets
`zik hide` and `zik show` at the root, since users do not know it as "the band". `login`, `doctor`, `tray` and
`status` stay at the root until use says otherwise.

### Old names dropped, not aliased

`1abf62a` removed `start`, `quit`, `use` and `players` without redirects; the project had few users. An unknown command
now suggests the close ones (same last word, or an edit distance of 2). `zik show` changed meaning in the move: raising
the window is now `zik player show`.

### `/zik <sentence>` to the agent, `/zik <command>` to the CLI

`hooks/route.ts` keeps a line for the CLI when it is a known command with the arguments it expects (`play` alone,
`seek 1:30`, `vol 40`, `shuffle on`, `search ...`, `player ...`), or a typo of a command of five letters or more
within an edit distance of 2. Short words go to the agent, because "trap" is a genre and not a typo of `tray`.

### The agent asks through a dialog

The agent's report is printed as a `system` line that the main model never reads, so an answer typed in the chat would
reach nobody. The agent ends a question with `CHOICES: a | b`; the hook removes that line, opens a dialog, and spawns a
new agent with the request plus the answer (`a59b30b`).

### The music agent on Haiku

`agents/music.md` runs on Haiku with only the eight jukebox tools, so playback requests cost little. When a playlist
name matches several, it must list them and ask (`3a4ccb9`); it used to start the biggest on its own.

## Login

The analysis behind these is in [analyses/login.md](analyses/login.md).

### jukebox stores no token

Both Deezer players already accept the `arl` cookie and keep it, so jukebox hands it over and forgets it: the secret
stays in one place. Calling Deezer's private API ourselves would duplicate what the players do, and the official OAuth
API gives no playback stream.

### The token never goes through `zik`'s arguments or output

`zik login` reads it from the clipboard (once), a pipe or a hidden prompt. The `/zik login` dialogs never offer to type
it, since a dialog shows it in clear and the session could keep it.

### The desktop app gets the token as an argument

`deezer-native "deezer://autolog/<arl>"` leaves the token visible in `ps` for a moment. That was accepted for a
single-user machine. Avoiding it would take a fork patch that reads the token from stdin or MPRIS.

### The clipboard is read once

Polling it stole the focus under GNOME Wayland (`833b6b1`); see [pitfalls.md](pitfalls.md).

### Browser profiles for the Chromium family only

Chromium-based browsers list their profiles in `Local State` and open one with `--profile-directory`. Firefox's `-P`
was never checked with an instance already open on another profile, so Firefox gets no profile choice. Any browser can
still be set as a plain command.

## Resume

### Local resume only

`last.json` holds the last track, its position and, for deezer-tui, the queue. Nothing played on the website or
another device is read, because no endpoint exposing Deezer's own history was found.

### A queue comes back as its source when possible

The daemon does not say where a queue came from. A queue holding exactly the tracks of the playlist page still loaded
in the daemon is taken as that playlist, reloaded from Deezer, with its sort order kept if the playlist did not change.
Any other queue, a mix for instance, comes back as the saved tracks: at most 300 around the current one, without their
`TRACK_TOKEN`, which expires and which the daemon fetches again. The first version always resumed inside the track's
album and got personal playlists wrong (`5535ccb`).

### `zik tray` takes the notes, not the band

A note needs the daemon's queue over its socket. In the band, every open Claude session would do that work; on the
way of a command, it would slow playback down. The tray runs once per machine and waits three seconds after a change,
so a run of skips saves once (`6485c61`). A status read still saves at once and keeps the previous queue until the
fresh one arrives.

## The band

### `busctl` instead of node

The band reads the bus with `busctl` (`1a1d88a`, then `4cea0cb`); the numbers are in
[analyses/band-performance.md](analyses/band-performance.md). It still asks the CLI which players to show, but only
when a player comes or goes or a setting changes, so the filter rules stay in `lib/generic.js`.

### Two renderings, one state

The terminal and desktop bands are separate files sharing `hooks/player.ts`. The desktop draws SVG buttons and an
equalizer that the page animates with SMIL; the terminal keeps text cells and the braille icon. Details in
[analyses/desktop-band.md](analyses/desktop-band.md).

### The terminal icon runs on the surface clock

Redrawing the band every 160 ms to move the icon made the desktop buttons flicker, so the icon became a `Client`
module (`50d1932`). Its clock ticks only while a track plays in a focused window with motion allowed.

### Five icon styles

`braille`, `mirror`, `scroll`, `wave` and `none` survived a side-by-side comparison of about fifteen (blocks,
quadrants, notes, pulse, a spinner, one-cell and three-cell variants; see the `feat(band)` commits of 2026-12-11).
Braille keeps the icon two cells wide, and `none` also removes the timer.

### `/zik icons` removed

`51e13e8` dropped it once `/zik config` previewed every style, animated.

### The desktop band stays above the prompt

Claude Desktop has no slot below the prompt or at the top. A lower bar for small icons was rejected: the title's text
line sets the height, and drawing the title in SVG would mean handling the font and truncation by hand.

### No status line segment

`89ec22b` removed the status line segment and its `dz://` link handler once the band had native buttons.

### No keyboard controls in the terminal band

Claude Code drops a Button's click when that click refocuses the window, so the transport and the title are `Client`s.
Outside a full pane the focus ring skips a `Client`, so ctrl+x tab could only land on a Button kept for that purpose,
and nothing on screen mentioned the space, `p`, `n`, `s` and `r` keys that worked from there. The terminal band dropped
both the keys and that Button; `/zik` covers the same actions.

### No band in the `claude agents` screen

Mods have no hook there (checked on Claude Code 2.1.347). The band is a `ui.render` on `AbovePrompt`, which only
exists inside a session, and no `RenderComponent` targets the session list. `AgentRow` looked close but draws a
subagent's row within a session, so it would show the track only while a subagent runs. A session opened from that
screen is a normal session and should show the band above its prompt (not checked). Revisit if the types gain a
component for that screen.

## Repository

### Images on an orphan branch

README images live on the `assets` branch, so `main` carries no binaries. `assets/demo/build.js` simulates them from
the real icon frames, which turns a feature change into a script run instead of a recording. Only the two Claude
Desktop screenshots are real captures.

### Tests without a test dependency

`node:test`, with fakes for the daemon (a unix socket), the bus and the launchers. `claude plugin test .` runs the
engine-level tests of the hooks.

### Commits and versions

Conventional Commits in lowercase (`type(scope): description`), and a version bump with each change users should get.
