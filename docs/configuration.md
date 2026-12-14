# Configuration

Settings live in two places: the plugin options, and a JSON file for what depends on one machine.

## Plugin options

Open `/config` in Claude Code and pick `jukebox`:

| Option      | Values                                        | Default   | Effect                                              |
|-------------|-----------------------------------------------|-----------|-----------------------------------------------------|
| `placement` | `left`, `center`, `right`                     | `right`   | where the player sits in the band                   |
| `buttons`   | `left`, `right`                               | `left`    | side of the title for the buttons                   |
| `width`     | number of columns                             | `50`      | fixed width, longer titles are cut; capped at the terminal's width |
| `icon`      | `braille`, `mirror`, `scroll`, `wave`, `none` | `braille` | animated icon before the title, see [Playing icon](usage.md#playing-icon) |
| `players`   | `all`, `supported`                            | `all`     | `all` shows any MPRIS player with a track loaded; `supported` only the Deezer players |

## Per-machine file

`~/.config/jukebox/config.json`, or under `$XDG_CONFIG_HOME` when set. The file is optional. `zik login` creates it
with mode 0600 when you save a browser.

```json
{
    "browser": ["google-chrome", "--profile-directory=Default"],
    "launchers": { "deezer-desktop": "/path/to/launcher" },
    "ignore": ["mpv*"]
}
```

| Key         | Value                                   | Effect                                                     |
|-------------|-----------------------------------------|------------------------------------------------------------|
| `browser`   | a command, or `[command, ...args]`      | opens the login page of `zik login --open` instead of the system default |
| `launchers` | `{ "<player id>": "<command>" }`        | replaces the player's default `start` command for `zik player start` |
| `generic`   | `false`                                 | drives only the registered players, ignoring other MPRIS players |
| `ignore`    | glob or list of globs on the bus name   | other MPRIS players to leave alone, on top of the browsers |
| `allow`     | glob or list of globs on the bus name   | lifts an ignore, for example `"firefox*"` to drive a web player |

The bus name is what follows `org.mpris.MediaPlayer2.`, which `busctl --user list | grep mpris` shows.
`JUKEBOX_PLAYER` also takes such a name, to force one player.
`zik doctor` checks each player's launcher (the configured one, else the default) and whether the player answers.
