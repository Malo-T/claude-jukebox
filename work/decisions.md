# Decisions

Each entry: what was chosen, why, and what was set aside. Newest themes last within each section.

## Scope and layering

**MPRIS is the common layer; a service only adds what MPRIS lacks.** The project started as a Deezer remote with a
client per app. After a demo, the remark that MPRIS already is the shared API led to a reframe (0.11.0): any MPRIS
player gets transport control, and `lib/services/` adds search, play by id, playlists and login where a player
supports them. Set aside: one client per player for everything, which would have locked out VLC, Spotify and the
rest.

**Browsers are excluded from the generic mode by default.** Without the filter a pause could land on a YouTube tab.
`ignore` and `allow` in the config adjust it. Before 0.11.0 the opposite held (a whitelist of known buses), which was
safe but blind to any other player.

**Linux only, for now.** The blocker is MPRIS over D-Bus, not the desktop environment.
[docs/other-platforms.md](../docs/other-platforms.md) holds the port analysis. Windows (SMTC) is feasible with partial
features; macOS is deferred: no public API controls the current player, and the private MediaRemote framework is said
to be locked down since macOS 15.4 (not verified).

**The deezer-linux fork is its own repository.** jukebox needs only its MPRIS patches; the launcher and desktop entry
moved there (`3a4b647`).

**The repository root is the plugin** (`c725fa5`), so installing is two commands (`claude plugin marketplace add`,
then `claude plugin install`), with no subdirectory to point at.

## Choosing and starting a player

**Order: `JUKEBOX_PLAYER`, then `zik player use` while that player runs, then the one playing, then deezer-tui, then
the first on the bus.** deezer-tui wins over the desktop app when both run and neither plays (`c5c7ccd`; the commit
records no reason beyond making deezer-tui the default player). Open point: with two players playing, the first one found wins, not the last one
used.

**Only `play` starts a player.** With none running, `play` launches `JUKEBOX_PLAYER`, else the one set with
`zik player use`, else deezer-tui, and waits up to 15 s for it on the bus. `pause`, `next`, `prev` and `toggle` never
start anything: a stray command should not open an app. Whether `toggle` should start one too is still open.

**One launcher per player, overridable per machine.** Each registered player declares its `start` command;
`launchers.<id>` in the config replaces it. Set aside: a single `JUKEBOX_COMMAND`, which stopped making sense with two
players.

**deezer-tui starts as a background daemon on a random item with shuffle on** (`a26e7c9`, `2623865`). It was first
started inside a terminal window (`b522853`), replaced the same day by the daemon with no terminal.

## Commands

**`<cli> <target> <action>`, as docker does.** Player commands live under `zik player show|use|list|start|quit`; the
band has `zik hide` and `zik show` at the root because "band" is not a word users know. `login`, `doctor`, `tray` and
`status` stay at the root until use says otherwise.

**Old names were dropped, not aliased** (`1abf62a`). The project had few users; an unknown command now suggests the
close ones (same last word, or an edit distance of 2). `zik show` changed meaning in the move (raising the window is
now `zik player show`).

**`/zik <sentence>` goes to the music agent; `/zik <command>` goes to the CLI.** `hooks/route.ts` keeps a line for the
CLI when it is a known command with the arguments it expects (`play` alone, `seek 1:30`, `vol 40`, `shuffle on`,
`search ...`, `player ...`) or a typo of a long command (5 letters or more, distance 2 or less). Short words go to the
agent: "trap" is a genre, not a typo of `tray`.

**The agent asks through a dialog, not through the chat.** Its report is printed as a `system` line the main model
never reads, so a typed answer would reach nobody. The agent ends a question with `CHOICES: a | b`; the hook opens a
dialog and spawns a new agent with the request plus the answer (`a59b30b`).

**The music agent runs on Haiku with only the eight jukebox tools** (`agents/music.md`), so playback requests cost
little. It must ask when a playlist name matches several (`3a4ccb9`): it used to pick the biggest one on its own.

## Login

Full analysis in [analyses/login.md](analyses/login.md).

**jukebox hands a token to the player and stores nothing.** Both Deezer players already accept the `arl` cookie and
keep it. One secret in one place. Set aside: calling Deezer's private API ourselves (it would copy what the players do)
and the official OAuth API (no playback stream).

**`zik` never takes the token on its command line and never prints it.** It reads the clipboard once, a pipe or a
hidden prompt. The `/zik login` dialogs never offer to type the token: a dialog shows it in clear and the session
could keep it.

**The desktop app does get the token as an argument** (`deezer-native "deezer://autolog/<arl>"`), visible in `ps` for
a moment. Accepted for a single-user machine; avoiding it would need a fork patch reading it from stdin or MPRIS.

**The clipboard is read once, never polled** (`833b6b1`): see [pitfalls.md](pitfalls.md).

**Browser and profile choice is supported for the Chromium family only.** Its profiles are listed in `Local State`
and opened with `--profile-directory`. Firefox's `-P` with an instance already open on another profile was never
checked, so Firefox gets no profile choice; any browser can still be set as a free command.

## Resume

**Resume is local.** `last.json` holds the last track, its position and, for deezer-tui, the queue. What was played on
the website or another device is not read: no endpoint exposing Deezer's own history was found.

**The queue is restored as its source when it can be.** The daemon does not say where a queue came from. A queue
holding exactly the tracks of the playlist page still loaded in the daemon is taken as that playlist and reloaded
from Deezer, keeping the sort order if the playlist did not change. Any other queue (a mix) is restored as the saved
tracks, at most 300 around the current one, without their `TRACK_TOKEN`, which expires (the daemon fetches a fresh
one). The first version always resumed inside the track's album, which broke on personal playlists (`5535ccb`).

**`zik tray` notes the track, not the band** (`6485c61`). A note needs the daemon's queue over its socket; doing it in
every Claude session's band would multiply the work, and doing it on the way of a command would slow playback. The
tray is one process per machine and waits three seconds after a change, so a run of skips saves once. A status read
still saves right away, keeping the previous queue until the fresh one arrives.

## The band

**The band reads the bus with `busctl`, not node** (`1a1d88a`, then `4cea0cb`). See
[analyses/band-performance.md](analyses/band-performance.md).

**It still asks the CLI which players to show**, only when a player comes or goes or a setting changes, so the filter
rules exist once, in `lib/generic.js`.

**Terminal and desktop renderings are separate files sharing one state** (`hooks/player.ts`). The desktop band uses
SVG buttons and an equalizer animated by SMIL in the page; the terminal keeps text cells and the braille icon. See
[analyses/desktop-band.md](analyses/desktop-band.md).

**The animated icon is a `Client` module on the surface clock** (`50d1932`). Redrawing the band every 160 ms made the
desktop buttons flicker. The clock only ticks while a track plays in a focused window with motion allowed.

**Five icon styles kept** (`braille`, `mirror`, `scroll`, `wave`, `none`) after comparing about fifteen side by side
(blocks, quadrants, notes, pulse, a spinner, one-cell and three-cell variants; see the `feat(band)` commits of
2026-12-11). Braille keeps the icon two cells wide. `none` also removes the timer.

**`/zik icons` was dropped** (`51e13e8`) once `/zik config` previewed every style with its animation.

**On Claude Desktop the band stays above the prompt.** No slot exists below the prompt or at the top there. Making the
bar lower with the icon size was rejected: the title's text line sets the height (about 20 px), and drawing the title
in SVG would bring font and truncation problems.

**The status line segment and its `dz://` link handler were removed** (`89ec22b`) once the band had native buttons.

## Repository

**Images live on the orphan `assets` branch**, so `main` carries no binaries. They are simulated by
`assets/demo/build.js` from the real icon frames, so a feature change means running a script, not recording a
session. Only the two Claude Desktop screenshots are real captures.

**Tests use `node:test` and no test dependency.** Fakes stand in for the daemon (a unix socket), the bus and the
launchers. Engine-level tests of the hooks run with `claude plugin test .`.

**Conventional Commits**, lowercase (`type(scope): description`), and a version bump with each user-visible change.
