# Ideas not built yet

Each idea carries what is already known, so nobody digs twice. None is a commitment; once one is built or rejected,
move it to [decisions.md](decisions.md).

## New players and platforms

### Spotify as a service

Its transport already works through the generic mode. A service would add search, play by id and playlists, with its
own catalogue, ids and app under `lib/services/spotify/` (see "Adding a streaming service" in `CONTRIBUTING.md`).
`afff22b` shaped the registry with this in mind.

### A guide to writing a connector

`CONTRIBUTING.md` lists what a service and a player export. A guide would add the split between catalogue and player
(`catalog.js` against `desktop.js` and `tui.js`), what MPRIS gives for free, how `zik doctor` and `zik login` reach a
player, testing against a fake daemon, and a minimal example.

### Windows, then macOS

[docs/other-platforms.md](../docs/other-platforms.md) has the plan. Step one is a backend interface (`status`,
`control`, `seek`, `setVolume`, `setShuffle`) with `lib/mpris.js` as its first implementation. macOS needs a test on a
real machine before anything is decided.

### `/zik setup`

A guided flow that picks the player, checks its launcher and signs in. The parts exist: `zik doctor`,
`zik login --list` and the `/zik login` dialogs.

## Library and details

### Favourites and playlists

Like or unlike the current track, follow a playlist, add a track to one of the user's playlists or remove it, as MCP
tools, `/zik` commands and perhaps a band button. MPRIS has nothing for this. The deezer-tui daemon is the first place
to look: it has a `--like` option and keeps `~/.config/deezer-tui/favorites_cache.json`. Failing that, Deezer's
authenticated API with the `arl` (see [analyses/login.md](analyses/login.md)).

### `zik details`

Album, year, duration, track number, the playlist or album being played, a link. A service could add what comes next;
a generic player only has its `Metadata` and, sometimes, a `TrackList`.

### Ranking playlists in search

`search -t playlist` returns title, author, track count and id, which cannot answer "the most popular playlist with
X". The public API has `fans` on `/playlist/<id>` but not in `/search/playlist`, so ranking costs one call per result;
limit it to the first few. Listing a playlist's artists was judged not worth the calls.

### Resume across devices

Resume is local. Picking up what was played on the website or a phone needs an endpoint for Deezer's history or
current queue, and none has turned up.

## The band

### A detail panel on Claude Desktop

Opened from the title: cover (`mpris:artUrl`, an https JPEG with deezer-tui), a progress bar to click on (`Position`,
`mpris:length`), volume, the user's playlists, search, a player switch. A `Client` cannot sit in a `Button` or draw
`Image` or `Progress`, and animations must stay in a `Client`. Nobody has checked whether either Deezer player exposes
`TrackList`.

### Free values in the settings pane

A slider for width or icon size and a colour picker. The engine has neither. A `Client` could draw a track and take
clicks through `surface.onPointer`, then post to a `ui.message` hook running `zik config width N`; a numeric question
dialog is the simpler fallback. For colour, an `Input` taking `#rrggbb` next to a hue strip to click. `lib/settings.js`
would then need ranges instead of fixed lists.

### A scrolling title

When "title - artist" is wider than the band, a `Client` could slide a window of `surface.columns` cells with
`surface.every`, pause at each end, and stop in pause or when motion is reduced. An SVG with SMIL would scroll more
smoothly on the desktop, but it needs the text's width, which nothing measures.

### The last player used

Remembering it would settle the case where two players play at once; today the first one found wins.

## Behaviour

- Shuffle on the desktop app: read the value back after writing it, or wait for its `PropertiesChanged`, since a
  second toggle sent right after the first reads the old value and sets the same state again.
- "No player is running" could suggest `zik player start` when a launcher is found.
- Should `toggle` start a player as `play` does? Undecided.
- Firefox profiles for `zik login --open`, once `-P` is checked against an instance already open.
- `zik tray` opens its own bus connection and does not yet catch a dropped bus the way `lib/mpris.js` now does
  (`b92f12f`).

## The deezer-linux fork

- Reload the playlists after a sign-in: call `loadPlaylists()` at the end of `loginWithArl`, or retry sooner after an
  empty result. Today the list stays empty for about ten minutes (patch 21).
- Expose the session state over MPRIS so `zik doctor` can report "NOT signed in" for the desktop app; `isLoggedIn()` in
  the app's `main.js` already knows.
- Offer the `OpenUri` and `Playlists` patches upstream to aunetx/deezer-linux.

## Repository

- Replace the simulated band gif with a real capture, and add captures of `/zik config` and `zik doctor`.
- Type-check the hooks in CI. The engine's type definitions would first have to be available outside a local install.
