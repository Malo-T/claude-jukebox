# Usage

| From       | Example                                                                        |
|------------|--------------------------------------------------------------------------------|
| Prompt     | "passe au morceau suivant", "lance ma playlist UK Garage"                      |
| `/zik`     | `/zik next`, `/zik vol 40`, `/zik seek 1:30`, `/zik search -t album discovery` |
| `/zik` + a sentence | `/zik play some jazz`, `/zik lance ma playlist UK Garage`         |
| Shell      | `zik status`, `zik play-id track 3135556 --mix`                                |

`zik help` (or `/zik help`) lists every command.

## Asking Claude

Claude calls the MCP tools: `status`, `playback`, `seek`, `set_volume`, `shuffle`, `search`, `my_playlists`, `play`.
The plugin also ships a `music` agent on Haiku with only these tools, so Claude can hand such requests to a small
model instead of answering them itself.

`/zik` runs the CLI when the line is one of its commands with the arguments it takes: `/zik play` is the command,
`/zik play some jazz` a request. A request goes to the `music` agent on Haiku, which runs in the background; its
answer appears as a row that the session's model never reads. When the agent asks you to choose ("salsa" matches two
playlists), a dialog lists the titles, and the agent plays the one you pick.

`seek` takes seconds (`90`), a time (`1:30`) or a shift from the current position (`+10`, `-10`), and stays inside
the track.

With no player running, `play` (`/zik play`, or the `playback` tool) launches the default one first: the player chosen
with `zik player use`, else deezer-tui. A player jukebox does not register needs `launchers.<id>` in the
[config file](configuration.md#per-machine-file). The other actions never start a player.

## Resume

`play` (and the play/pause toggle) resumes where you stopped when the player starts with nothing loaded: it replays
the last track and seeks back to its position. jukebox notes the track every time it reads the status, which
`zik pause`, `zik player quit`, `/zik status` and the MCP tools all do, in `~/.local/state/jukebox/last.json`
(`$XDG_STATE_HOME` moves it). With deezer-tui, `zik tray` (started with it, or by the band when it sees deezer-tui)
also notes it three seconds after each track change or pause, once per machine however many Claude sessions are open.
With another player, a track left from its own window or the band buttons is only noted at the next status read. What
you played on the Deezer website or another device is not read.

With deezer-tui, jukebox also notes the queue, so the track resumes inside what you were playing. A playlist plays
again as that playlist, reloaded from Deezer, with its sort order kept while the playlist is unchanged. A mix or any
other queue comes back as the saved tracks, up to 300 around the current one. A track no longer in its playlist
falls back to the saved tracks. The Deezer desktop app gives no queue, so it replays the track inside its album.

## The band

The band draws the current track above the prompt, with ⏮ ⏯ ⏭, shuffle and repeat buttons. It follows MPRIS
signals, so it redraws as soon as the track or a mode changes. Repeat cycles off, playlist, then track (shown as a
repeat icon with a 1). Deezer ignores the repeat button on a Flow or a mix.
[Configuration](configuration.md#plugin-options) covers its placement, buttons, width, separator and player name, and
`/zik config` opens a pane to change them while you listen (see [the pane](configuration.md#the-zik-config-pane)).

Claude Code draws the band with its own tools on each surface. The terminal and mobile get text cells. Claude
Desktop gets SVG buttons and an equalizer that the page animates by itself. VS Code gets the same equalizer and glyph
buttons, because it draws a button's label and never an image inside it.

In the terminal, a click on a button or on the title works even when it brings the window back into focus. A click on
the title, or on the `[+]` after it, opens or closes the `/zik config` pane. From the keyboard, ctrl+x tab selects the
band on `[+]`: space plays or pauses, `p` and `n` go to the previous and next track, `s` toggles shuffle, `r` cycles
repeat, and Enter opens or closes the settings.

The band appears by itself when any MPRIS player has a track loaded, playing or paused, and goes away when the player
closes. Browsers are left out, so a pause never lands on a YouTube tab (see
[Per-machine file](configuration.md#per-machine-file)). With several players it shows the one that plays, else the
first with a track.

## Choosing the player, hiding the band

| Command                   | Effect                                                                            |
|---------------------------|-----------------------------------------------------------------------------------|
| `zik hide`                | hides the band                                                                    |
| `zik show`                | shows it again                                                                    |
| `zik config`              | the band settings; `/zik config` opens the pane                                   |
| `zik player use <player>` | the band and every command drive this player (an id such as `deezer-tui`, or a bus name such as `vlc`) while it runs |
| `zik player use auto`     | back to the automatic choice                                                      |
| `zik player use`          | shows the chosen player and the running ones                                      |
| `zik player list`         | lists the players found on the bus                                                |
| `zik player show`         | brings the player's window up                                                     |
| `zik player start`, `zik player quit` | launch a player, close the active one                                 |

Commands about the player take the `player` prefix, the ones about the band do not. A mistyped command answers with
the closest ones.

The choice and the hidden flag live in `~/.local/state/jukebox/ui.json`. In Claude Code, `/zik player use`,
`/zik hide` and `/zik show` redraw the band at once; from a shell it follows at your next prompt.

## Playing icon

While a track plays, a small animated icon precedes the title, drawn with braille dots so it stays narrow. It freezes
in a low pose on pause, and stands still while the window is out of focus or motion is reduced. The `icon` option of `/config` picks the style. Claude Desktop and VS Code draw an SVG equalizer instead, set with `equalizer`, `size` and `accent` (see [their pane](configuration.md#on-claude-desktop-and-vs-code)). The styles for the terminal:

| Value               | Look                                              | Width   |
|---------------------|---------------------------------------------------|---------|
| `braille` (default) | three equalizer bars, `⣾⡀ ⣦⡄ ⣆⡆`                  | 2 cells |
| `mirror`            | bars growing from a middle line, `⢾⠰ ⠶⠶ ⡇⠶`       | 2 cells |
| `scroll`            | a history of amplitudes sliding left, `⣶⣆ ⣶⣠ ⣆⣴`  | 2 cells |
| `wave`              | a one-dot wave of random half-waves, `⠤⠊ ⠔⠑ ⠊⢂`  | 2 cells |
| `none`              | no icon, and no timer redrawing the band          | none    |

`/zik config` lists the styles in its Visualizer row, each one moving, and a click applies it.

## The zik CLI

`zik` is optional: the plugin does not need it, and `/zik` covers the same commands inside Claude. From a clone:

```sh
npm install                                    # MCP SDK, dbus-next
ln -s "$PWD/bin/zik" ~/.local/bin/zik
zik help                                       # every command
zik doctor                                     # launcher found? player running? signed in?
zik player start [deezer-desktop|deezer-tui]   # launch a player (default: deezer-tui, as a background daemon)
zik player quit                                # close the active player (the deezer-tui daemon stops too)
zik tray [--background]                        # tray icon and resume notes while the deezer-tui daemon runs
```
