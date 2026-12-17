# Pitfalls

Things that cost time once. When the code works around one, the entry says where.

## deezer-tui daemon

- The daemon keeps the last detail page loaded. After `GetAlbumDetail` the next snapshot may still hold the
  previous album, and asking again for the album already loaded changes nothing. Only a snapshot received after the
  command counts: `until(..., fresh = true)` in `lib/services/deezer/tui.js` (`c586d38`).
- The daemon never renews its gw-light `api_token`. Hours after its login, every gateway call fails with
  `VALID_TOKEN_REQUIRED`, and album and artist pages swallow the error (`get_tracks(...).unwrap_or_default()`):
  they arrive with no tracks and no error. The playlist list comes back empty, its error only in `status_msg`
  (translated prefix, then the raw `VALID_TOKEN_REQUIRED`). Playlist pages it cached keep playing, which hides it.
  Measured on 2026-12-16: still fine 7 h after start, expired at 23 h (a session token probe failed between 8 and
  23 h; a fresh `deezer.getUserData` token works at once). `play` fails on an empty page, `myPlaylists` on
  `VALID_TOKEN_REQUIRED`, both telling to restart the daemon.
- `OpenUri` is a no-op and there is no `Playlists` interface. Playing an item and listing playlists go through
  the socket (`~/.config/deezer-tui/daemon.sock`, one JSON command per line in, one `{"Snapshot": ...}` per line out).
- No `PropertiesChanged` for `Shuffle` and `LoopStatus`, and writes apply asynchronously. The band reads back
  300 ms after a write (`setProperty` in `hooks/player.ts`). A change made in the TUI itself shows at the next track.
- A track has no play command of its own. It plays inside its album (found through the public catalogue); an
  artist's radio is a mix seeded from their top track. Loading a page replaces what the TUI shows for that type.
- The daemon opens a list on its first item, shuffle or not. jukebox picks a random start index when shuffle is on.
- Loading a track resets the position to zero. Resume waits for the `Playing` state before seeking.
- The queue has no source. `PlayFromPlaylist` plays the playlist page currently loaded, so a queue equal to that
  page is the playlist; nothing else says where a queue came from. A mix asked again comes back different.
- `TRACK_TOKEN` expires. Save the queue without it; the daemon fetches a fresh one when it is missing.
- The daemon may export its MPRIS object a moment after taking the bus name. `zik tray` retries its first look.
- No `Seeked` signal, and `Position` moves by the second. Whether it emits a `PropertiesChanged` for each second
  was never observed; the band ignores `Position` either way.
- Its sign-in is interactive. Run `deezer-tui` in a terminal once, sign in, close the window: the daemon goes on.
  On the `Login` screen jukebox refuses to act and says so.

## Deezer desktop app (deezer-linux fork)

- The app applies a shuffle change late, so a second toggle sent right after the first reads the old value and sets
  the same state again. Read the value back instead of trusting the write.
- The playlist list stays empty for about ten minutes after a sign-in. Patch 21 loads it on `did-finish-load` and
  every ten minutes. `zik doctor` therefore never says "NOT signed in" for the desktop app, only "signed in" (some
  playlists) or "session unknown".
- The app is single-instance. Launching `deezer-native "deezer://autolog/<arl>"` while it runs hands the link to
  the open window; `loginWithArl` wipes the previous session before setting the new cookie.
- The browser hands the sign-in over by itself only if a `deezer://` handler is registered
  (`xdg-mime query default x-scheme-handler/deezer`). Without one, copy the link instead.
- Deezer ignores the repeat button on a Flow or a mix.

## Any MPRIS player

- A local file without tags has no `xesam:title`. It looked like "nothing loaded" and seek refused to act. Both
  `lib/mpris.js` and the band fall back to the file name (`23aee05`).
- `busctl get-property` stops at the first property a player lacks (Chromium has no `Shuffle`). The band reads
  everything with one `GetAll`.
- dbus-next reports an unreachable or dropped session bus as an `error` event, and Node exits when nothing listens.
  It took the whole MCP server down until `session()` in `lib/mpris.js` turned it into a rejected call (`b92f12f`).
  Any new `dbus.sessionBus()` needs the same guard.
- VLC publishes `vlc` and `vlc.instance<pid>` for the same player: `lib/generic.js` keeps the plain name.
- VLC as a snap needed the `kf6-core24` snap to start, and cannot open files under hidden directories.
- `next` on a paused player starts playback, and playing an album with shuffle on starts on another track than
  the first. Both come from the players themselves.

## Mod engine (plugin hooks)

- An atom is readable only in the module that declares it. Hence `readNow()` exported from `hooks/player.ts`.
- `$` can only be passed to a named `function` declared outside the hook's file, never to an object's method: `backend.read($)` fails the module load with "$ itself is passed as an argument" (`hooks/backend.ts` dispatches with a switch for that reason).
- A `Client` module cannot draw `Svg`, `Image` or `Progress`, and cannot sit inside a `Button`.
- On Claude Desktop a `Button` takes a single `Text` child. Several made the whole band disappear.
- Every atom write redraws the band, and on the desktop each redraw makes the buttons blink under the pointer.
  Write only when the content changed, and animate in a `Client` on the surface clock.
- The validator refuses two `session.start` handlers without a matcher in one module: `hooks/index.ts` holds the
  only one.
- `/clear` raises no `session.start` and may empty the atom while the module keeps its last read.
- `$.ui.ask` takes two to four options. Longer lists go through `pick()` in `hooks/pick.ts`, paged with "More...".
- The main model never reads a `system` line. A question printed there gets no typed answer; use a dialog.
- The type definitions are not in the repository. `tsconfig.json` extends `.claude-plugin/types/tsconfig.json`,
  which is git-ignored and comes from Claude Code's mod authoring tooling. Without it `tsc` fails on a fresh clone.

## Claude Desktop

- Claude Desktop reads plugins from `~/.claude/plugins/cache`, even when the terminal runs Claude Code with another
  config directory. To try a working copy there, set `CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json`; the
  installed plugin still loads too, so two bands show until it is disabled. Remove the key afterwards.
- An installed plugin updates only when its version changes: `/plugin marketplace update jukebox`, then
  `/reload-plugins`.
- The gap between the second and third columns of the braille icon comes from the font, not the frames.

## Desktop environment

- Under GNOME Wayland `wl-paste` takes the focus for a moment. Polling the clipboard made right-click impossible
  in the browser. Read it once (`833b6b1`).
- GNOME shows no tray icon without the AppIndicator extension.
- An autostart `Exec=` line does not expand variables: wrap it in `sh -c` (`42d3308`).
- Both Deezer players open the sign-in page in the system's default browser, through `xdg-open`. `BROWSER` is
  often ignored under GNOME. `zik login --open` opens the page itself with the configured browser instead.
- Chrome "web app" `.desktop` files are not profiles. Profiles are in `Local State` under `profile.info_cache`.

## Tests and manual tries

- Never let a test reach a real launcher or a real socket. Point `XDG_CONFIG_HOME`, `XDG_STATE_HOME` and
  `DEEZER_TUI_SOCKET` elsewhere and empty `PATH`. `zik login` overwrites the player's session: a test once started
  the real desktop app with a fake token and signed the account out (see [fixes.md](fixes.md)).
- `zik play` with no player running starts a real one (0.11.0 and later).
- Manual tries play real music. Pause and set the volume back afterwards.
- A quoting mistake once kept the MCP server from starting (`dc5b44e`) and no test noticed. `test/mcp.test.mjs` now
  starts the real server; keep it passing after touching `mcp/server.mjs`.
- A running `zik tray` keeps the code it started with. Restart it after an update:
  `pkill -f 'zik tray' && zik tray --background`.
- `git log assets` is ambiguous between the `assets` branch and the `assets/` directory: write
  `git log refs/heads/assets --`.
