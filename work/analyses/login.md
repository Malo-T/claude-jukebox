# Signing in to Deezer

The question was how jukebox could get a user signed in: add a token login to the desktop app, call Deezer's
authentication ourselves, or something else. Read from deezer-tui 1.22.0's sources and the fork's `main.js` in
December 2026.

## The `arl` token

`arl` is the deezer.com session cookie: a long-lived token worth a password, with full access to the account. Both
players sign in with it. It must never appear in a log, a commit, a note or a message, and should not be pasted into
a Claude conversation, where it would pass through the model.

## deezer-tui

- Three ways in: the "Login" button (browser flow, `web_login.rs`), typing the `arl` (key `w`), and its config file.
- **The daemon takes the token on its socket**: `{"Login":{"arl":"..."}}` (`protocol.rs`, `daemon.rs`). It stores it
  in `~/.config/deezer-tui/config.json` (mode 0600) and signs in again by itself at start.
- The browser flow opens `https://www.deezer.com/desktop/login/electron/callback` and waits for the
  `deezer://autolog/<arl>` link (through a temporary handler) or for the token pasted on stdin. Its parser accepts
  `deezer://autolog/<arl>`, `autolog/<arl>` or the bare token (hex, 128 characters or more).
- It checks the token with `deezer.getUserData` on `https://www.deezer.com/ajax/gw-light.php`, the site's internal
  API. Family accounts: `user.loginMulti`, then a profile is chosen (`SelectFamilyProfile` on the socket).
- No command-line option signs in.

## Desktop app (deezer-linux fork)

- **It already accepts a token, with no patch.** The deep link `deezer://autolog/<arl>` (or
  `deezer://www.deezer.com/autolog/<arl>`) calls `handleAutolog`, then `loginWithArl`: the app clears the previous
  sign-in, sets the cookie and reloads.
- It is single-instance: `deezer-native "deezer://autolog/<arl>"` while it runs hands the link to the open window;
  started cold with the same argument it handles it too.
- Patch 22 of the fork keeps session tokens out of its logs.
- A patch would only help to avoid passing the token as an argument (visible in `ps` for a moment), by reading it
  from stdin or MPRIS.
- MPRIS says nothing about the session. A non-empty `Playlists` list means signed in; an empty one means nothing,
  since it stays empty for about ten minutes after a sign-in and an account may have no playlist.

## Calling Deezer ourselves

- **The `arl` route** (cookie plus `gw-light.php`) does everything, but it is an internal API that can change without
  notice, and a third-party client using it is outside Deezer's official terms. Copying what the players do brings
  nothing while they handle it. The one possible gain: checking a token with `getUserData` before handing it over.
- **The official OAuth API** (developers.deezer.com) needs a declared app and per-user tokens. As far as known it
  reaches profile, playlists and favourites but not playback, so it cannot drive a player.
- Search already uses the public catalogue API, with no sign-in (`lib/services/deezer/catalog.js`).

## What was built

`zik login [player] [--open] [--clipboard] [--profile <id|name>]` (`lib/login.js`):

- The token comes from the clipboard (read once), a pipe or a hidden prompt. Never from the command line, never printed.
- deezer-tui: `Login` on the socket, then `SelectFamilyProfile` if the account has several profiles.
- Desktop app: `deezer://autolog/<arl>` through its launcher.
- `--open` opens the callback page in the configured browser (`browser` in the config: a command, or a command and
  its arguments). For the desktop app, if a `deezer://` handler is registered, the browser hands the sign-in over by
  itself and nothing needs copying.
- Without arguments in a terminal: an interactive menu (player, method, browser and profile). Outside a terminal
  (`! zik login` in Claude Code has no TTY) it points to the flags instead.
- `/zik login` in the plugin asks the same questions through dialogs and never offers to type the token.
- `zik doctor` and `zik login --list` report `signed in [as <user>]`, `NOT signed in` or `session unknown`.

## Choosing the browser

Both players open the page in the system's default browser through `xdg-open`; neither has an option to choose.
Changing the system default would affect every link on the machine, and `BROWSER` is often ignored under GNOME, so
`zik login --open` opens the page itself.

- Installed browsers: the `.desktop` files declaring `x-scheme-handler/https` under `XDG_DATA_HOME` and
  `XDG_DATA_DIRS` (snap and flatpak included). The default one: `xdg-settings get default-web-browser`.
- Chromium family (Chrome, Chromium, Brave, Edge, Vivaldi): profiles listed in `<config>/<browser>/Local State`
  (`profile.info_cache`: directory to display name), opened with `--profile-directory=<directory>`. The config
  directory differs per browser, so `lib/browsers.js` keeps a table.
- Firefox: `profiles.ini` lists profiles and `firefox -P <name> <url>` targets one, but what happens with an instance
  already open on another profile was never checked. No profile choice for Firefox yet.
- Chrome "web app" `.desktop` files are not profiles.

The profile list is read locally and only used to build the command.
