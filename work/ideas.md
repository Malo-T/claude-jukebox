# Ideas not built yet

Each idea carries what is already known, so nobody redoes the digging. None is a commitment. Once one is built or
rejected, move it to [decisions.md](decisions.md).

## New players and platforms

**Spotify as a service.** Its transport already works through the generic mode. A service would add search, play by
id and playlists: its own catalogue, ids and app (`lib/services/spotify/`, see "Adding a streaming service" in
`CONTRIBUTING.md`). The registry was shaped for this in `afff22b`.

**A guide to writing a connector.** `CONTRIBUTING.md` lists the exports of a service and a player. A fuller guide
would cover the split between catalogue and player (`catalog.js` against `desktop.js` and `tui.js`), what MPRIS
already gives, `zik doctor` and `zik login` hooks, and tests with a fake daemon, with a minimal example.

**Windows, then macOS.** Plan and order in [docs/other-platforms.md](../docs/other-platforms.md). The first step is a
backend interface (`status`, `control`, `seek`, `setVolume`, `setShuffle`) with `lib/mpris.js` as its first
implementation. macOS needs a test on a real machine before any decision.

**`/zik setup`.** One guided flow: pick the player, check its launcher, sign in. The pieces exist (`zik doctor`,
`zik login --list`, the `/zik login` dialogs).

## Library and details

**Favourites and playlists: like, add, remove.** Like or unlike the current track, follow a playlist, add a track to
one of the user's playlists or remove it; as MCP tools, `/zik` commands and maybe a band button. Start with what the
deezer-tui daemon exposes: it has a `--like` option and keeps `~/.config/deezer-tui/favorites_cache.json`. Otherwise
Deezer's authenticated API with the `arl` (see [analyses/login.md](analyses/login.md)). Nothing in MPRIS covers it.

**`zik details`.** More than `status`: album, year, duration, track number, the playlist or album in play, a link. A
service can add what comes next; a generic player gives only its `Metadata` and, if it has one, `TrackList`.

**Richer playlist search.** `search -t playlist` returns title, author, track count and id, so "the most popular
playlist with X" cannot be ranked. The public API gives `fans` on `/playlist/<id>`, not in `/search/playlist`: one
more call per result, to limit to the first few. Listing a playlist's artists was judged not worth it.

**Resume across devices.** Local resume exists. Following what was played on the website or a phone needs an endpoint
exposing Deezer's history or current queue; none found yet.

## The band

**A detail panel on Claude Desktop**, opened from the title: cover (`mpris:artUrl`; deezer-tui gives an https JPEG),
a clickable progress bar (`Position`, `mpris:length`), volume, the user's playlists, search, switching player. Known
limits: a `Client` cannot sit in a `Button` and cannot draw `Image` or `Progress`; keep any animation in a `Client`.
Whether either Deezer player exposes `TrackList` is unchecked.

**Free values in the settings pane**: a width or icon-size slider and a colour picker. The engine has neither element.
Options: a `Client` drawing a track and taking clicks through `surface.onPointer`, then posting to a `ui.message` hook
that runs `zik config width N`; or a numeric question dialog; for colour, an `Input` for `#rrggbb` plus a clickable
hue strip. `lib/settings.js` would need ranges instead of fixed lists.

**A scrolling title** when "title - artist" is wider than the band: a `Client` sliding a window of `surface.columns`
cells with `surface.every`, pausing at both ends, stopping on pause and when motion is reduced. On the desktop an SVG
with SMIL would be smoother but needs the text width, which cannot be measured.

**Remember the last player used** to settle the case where two players play at once (today the first one found wins).

## Behaviour

- **Shuffle on the desktop app**: read the value back after writing it, or wait for its `PropertiesChanged`, since two
  quick toggles give the same result.
- **"No player is running"** could offer `zik player start` when a launcher is found.
- **`toggle` starting a player** like `play` does: open question.
- **Firefox profiles** for `zik login --open`, once `-P` with an instance already open is checked.

## The deezer-linux fork

- **Reload the playlists after a sign-in**: call `loadPlaylists()` at the end of `loginWithArl`, or retry sooner after
  an empty result. Today the list stays empty for about ten minutes (patch 21).
- **Expose the session state over MPRIS**, so `zik doctor` can say "NOT signed in" for the desktop app. `isLoggedIn()`
  in the app's `main.js` already knows.
- **Offer the `OpenUri` and `Playlists` patches upstream** to aunetx/deezer-linux.

## Repository

- Replace the simulated band gif with a real capture, and add captures of `/zik config` and `zik doctor`.
- Type-check the hooks in CI, which first needs the engine's type definitions available outside a local install.
