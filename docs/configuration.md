# Configuration

Settings live in three places: the plugin options, the `/zik config` pane for what you pick while you listen, and a
JSON file for what depends on one machine.

## Plugin options

Open `/config` in Claude Code and pick `jukebox`:

| Option      | Values                                        | Default   | Effect                                              |
|-------------|-----------------------------------------------|-----------|-----------------------------------------------------|
| `placement` | `left`, `center`, `right`                     | `right`   | where the player sits in the band                   |
| `buttons`   | `left`, `right`                               | `left`    | side of the title for the buttons                   |
| `separator` | `space`, `line`, `tint`, `box`, `square`, `open` | `open` | sets the player apart from the conversation, see [Separators](#separators) |
| `separatorName` | `none`, `left`, `center`, `right` | `center` | where the player's name sits in the separator |
| `width`     | number of columns                             | `50`      | fixed width, longer titles are cut; capped at the terminal's width |
| `icon`      | `braille`, `mirror`, `scroll`, `wave`, `none` | `braille` | animated icon before the title, see [Playing icon](usage.md#playing-icon) |
| `players`   | `all`, `supported`                            | `all`     | `all` shows any MPRIS player with a track loaded; `supported` only the Deezer players |
| `equalizer` | `on`, `off` | `on` | Claude Desktop and VS Code only: the animated equalizer before the title |
| `size` | `small`, `medium`, `large` | `medium` | Claude Desktop and VS Code only: size of the icons (on VS Code, the equalizer alone) |
| `accent` | `blue`, `green`, `orange`, `pink`, `text` | `blue` | Claude Desktop and VS Code only: colour of the equalizer, and on Claude Desktop of the toggles that are on; `text` follows the text colour |

## Separators

The band sits right under the conversation, so it can read as part of it. The `separator` option sets it apart:

| Value    | Look                                                                              | Extra rows |
|----------|-----------------------------------------------------------------------------------|------------|
| `space`  | a blank row above the player                                                      | 1          |
| `line`   | a dim rule `────` above the player, as wide as the player                         | 1          |
| `tint`   | the player's row on a tinted background, under a blank row (follows the theme; check a light one) | 2 |
| `box`    | a dim frame with round corners `╭╮╰╯` around the player                           | 2          |
| `square` | the same frame with square corners `┌┐└┘`                                         | 2          |
| `open`   | the default: an open frame with a top line and one side bar, on the side towards the middle of the screen: placed left, the bar is on the right (`─╮`, `│`); placed right, on the left (`╭─`, `│`); centred, on both sides | 1 |

A frame takes four columns from the title (its sides and a margin), an open one two, a tint two.

The `separatorName` option (`name` in the pane) writes the player's name in the separator, at the `left`, `center` or
`right`, for example `╭──── deezer-tui ────╮`. It is `center` by default; `none` turns it off. `space` and `tint` have no line, so the name takes
their blank row, outside the tint.

## The `/zik config` pane

![The /zik config pane: a preview of the band and the visualizers moving, one row per setting](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/config.gif)

`/zik config` opens a pane in Claude Code with one row per setting. Click a value to apply it: the choice is saved at
once, the band redraws, and the preview at the top shows what the band will look like. The preview moves, and so does
each visualizer. It uses the track playing now as its title, or one of a few example titles when nothing plays.
Escape closes it, whether the keyboard is in the pane or at an empty prompt.

| Row        | Values                                        | Effect                                           |
|------------|-----------------------------------------------|--------------------------------------------------|
| Follow     | `auto`, or a running player                   | the player the band and the commands drive, as `zik player use` |
| Band       | `shown`, `hidden`                             | as `zik show` and `zik hide`                     |
| Show       | `all`, `supported`                            | the `players` option                             |
| Visualizer | `braille`, `mirror`, `scroll`, `wave`, `none` | the `icon` option                                |
| Width      | 30, 40, 50, 60, 80, plus the current one      | the `width` option                               |
| Placement  | `left`, `center`, `right`                     | the `placement` option                           |
| Separator  | the styles of [Separators](#separators)       | the `separator` option                           |
| Name       | `none`, `left`, `center`, `right`             | the `separatorName` option                       |
| Buttons    | `left`, `right`                               | the `buttons` option                             |

The value in use is in brackets and coloured. The plugin option's value, the default option, carries a `*`: picking it clears your choice from the
file, so the option applies again. A pick wins over the plugin option until you clear it.

### On Claude Desktop and VS Code

Claude Desktop and VS Code open their own pane, with the same storage as the terminal's. The preview is the band as that surface draws it, lit up so
every state shows (playing, shuffle on, repeat one). The visualizer, the separator and its name do not apply to the
desktop band, so the pane leaves them out and adds three rows:

| Row | Values | Effect |
|-----------|--------------------------------------------|-------------------------------|
| Equalizer | `on`, `off` | the `equalizer` option |
| Icon size | `small`, `medium`, `large` | the `size` option |
| Accent | `blue`, `green`, `orange`, `pink`, `text` | the `accent` option |

The other rows (follow, band, show, placement, buttons, width) offer the same values as in the terminal. Each setting is a
menu showing the value in use, and the plugin option's value is marked `(default)`: pick it to clear your choice.

Each row has a command for a shell or a script:

```sh
zik config                  # what is set
zik config width 60         # a width the pane does not list
zik config width default    # back to the plugin option
```

The picks live under `band` in `~/.local/state/jukebox/ui.json`, next to the player and the hidden flag. If the pane
does not click on your surface, `/zik config menu` offers the same choices as dialogs.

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
