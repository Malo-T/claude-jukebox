# Deezer players

Full integration with Deezer needs one of two players. jukebox drives them but does not include them.

| Player | What it is | Install |
|--------|------------|---------|
| [deezer-tui](#deezer-tui) | a Rust client with a background daemon that keeps playing when its window closes | its own README |
| [Desktop app](#desktop-app) | an unofficial fork of the Deezer app, with a window and a tray icon | built from source |

Search uses Deezer's public API and needs no login. The players sign in separately: see [Sign in](#sign-in).
Without a player, the plugin installs and its tools answer "No player is running", except `play`, which starts the
default one.

## deezer-tui

[Tatayoyoh/deezer-tui](https://github.com/Tatayoyoh/deezer-tui) is a Rust client with a background daemon, released
about once a month. Install it from its README, start `deezer-tui` once and log in. The daemon keeps playing after the
window closes.

Its MPRIS server, `org.mpris.MediaPlayer2.deezer_tui`, handles play/pause, skip, volume, shuffle and repeat. Its
`OpenUri` does nothing and it has no `Playlists` interface, so `lib/services/deezer/tui.js` sends those requests as
JSON lines to the daemon socket, `~/.config/deezer-tui/daemon.sock` (`DEEZER_TUI_SOCKET` overrides it). A few things
behave differently from the desktop app:

- a track plays inside its album, so the rest of the album follows it;
- an artist's radio is a mix seeded from their top track, and a track can seed a mix too (`zik play-id track <id> --mix`);
- hours after its start (between 7 and 23 hours in one measurement), deezer-tui lists no playlist and loads albums,
  artists and mixes without any track: its Deezer session has expired. `zik` and the tools say so; restart deezer-tui.
- loading an album, playlist or artist replaces the detail page the TUI shows for that type;
- the daemon signals no shuffle or repeat change over D-Bus, so the band only picks up a change made in the TUI at the
  next track.

### Tray icon

The daemon has no tray icon, unlike the desktop app. `zik tray` stays in the foreground and shows one (a
StatusNotifierItem, so GNOME needs the AppIndicator extension) while `org.mpris.MediaPlayer2.deezer_tui` is on the
bus, and removes it when the daemon quits. The icon is the Deezer heart with a dark `>_` badge, so it cannot be
mistaken for the desktop app's, and the tooltip says `deezer-tui`. It has no menu and ignores clicks.

The tray also notes the track and queue three seconds after each track change or pause, so `play` picks up from that
track (see [Resume](usage.md#resume)). A desktop with no tray host shows no icon but still gets these notes.

`zik player start deezer-tui` launches the tray for you, and the band starts one with `zik tray --background` when it
sees deezer-tui running without it; a second tray exits at once. To start it at login instead,
save this as `~/.config/autostart/zik-tray.desktop` (adjust the path if `zik` is not in `~/.local/bin`):

```ini
[Desktop Entry]
Type=Application
Name=zik tray
Exec=sh -c 'exec "$HOME/.local/bin/zik" tray'
```

## Desktop app

The desktop app here is not the official Deezer app. It is a modified, unofficial fork,
[Malo-T/deezer-linux](https://github.com/Malo-T/deezer-linux) (branch `jukebox`), of the unofficial Linux port
[aunetx/deezer-linux](https://github.com/aunetx/deezer-linux). jukebox needs that fork, not the upstream or its
Flatpak, Snap and AppImage builds. The fork adds two MPRIS patches that jukebox relies on: `OpenUri` plays a
deezer.com link, and the `Playlists` interface lists the user's playlists. The branch also adds the `deezer-native`
launcher. It builds from source:

```sh
git clone -b jukebox https://github.com/Malo-T/deezer-linux.git
cd deezer-linux
make patch-new                                # downloads Deezer, patches it, installs into app/
ln -s "$PWD/local/deezer-native" ~/.local/bin/deezer-native
```

`local/README.md` in the fork covers the build requirements (`7z`), the `deezer://` login handler and updating after
an upstream release.

## Sign in

`zik login [player]` signs a player in with your Deezer token, the `arl` cookie. It gives full access to the account,
so keep it out of logs, commits and chats. The token comes from the clipboard (`--clipboard`), a pipe or a hidden
prompt, never from the command line.

Run in a terminal with no argument, `zik login` is interactive. It lists the installed players (`spotify` and others
show as not available), asks which one, then how to log in: browser, pasted token or clipboard. In Claude Code,
`/zik login` asks the same questions as dialogs, and the token comes from the browser hand-over or the clipboard.

Options:

- `--open` opens the login page. For `deezer-desktop` with a registered `deezer://` handler, the browser hands the
  login to the app and nothing else is needed.
- Otherwise, and for `deezer-tui`, copy the "Ouvrir Deezer" link, then press Enter (in a terminal) or run
  `zik login <player> --clipboard`. The clipboard is read once and needs `wl-paste`, `xclip` or `xsel`.
  `deezer-tui` receives the token through its socket and saves it itself; `deezer-desktop` receives a
  `deezer://autolog/<token>` link.
- `--profile <id|name>` picks a Deezer Family profile.
- `--browser <command|default> [--browser-arg <arg>]… [--save-browser]` picks the browser for one `--open`, and
  `--save-browser` keeps it in the [config file](configuration.md#per-machine-file). In interactive mode, the choices
  are the configured browser, the system default, a detected browser (from the `.desktop` files that handle `https`;
  Chromium-family browsers list their profiles by name) or a command you type.
- `--list` and `--browsers` print the players, and the configured and detected browsers with their profiles, as JSON
  for front ends.

## Start

`zik player start` runs the player's `start` command from the service registry. To use another launcher on one
machine, set it in the [config file](configuration.md#per-machine-file). With `deezer-tui`, shuffle on starts a
playlist, album or artist's top tracks on a random item; shuffle off starts on the first. The client forks its daemon
and exits, so `zik player start` launches it without a terminal, and `deezer-tui` opens its interface only when you
ask for it.
