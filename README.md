# jukebox

Play music from Claude. Ask for a playlist in plain words, skip a track with `/zik next`, or click the player band
above the prompt.

![Asking Claude to play a playlist: Claude calls the jukebox tools, the music starts and the band appears above the prompt](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/hero.gif)

## Three ways to control it

**Ask Claude.** "play Black Sabbath's top tracks", "put on my UK Garage playlist", "skip this one". Claude picks the
right tool, or hands the request to a small `music` agent so it costs almost nothing.

![Claude hands "play Black Sabbath's top tracks" to the music agent, and the band shows Paranoid](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/ask.png)

**Type `/zik`.** `/zik next`, `/zik vol 40`, `/zik seek 1:30`, `/zik search -t album discovery`. These commands run
instantly, with no model turn. Add a sentence instead, `/zik play some jazz`, and the `music` agent handles it in the
background without waking your session's model.

![/zik search, /zik play-id and /zik next with their instant answers](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/zik.png)

**Click the band.** The current track, an animated icon and ⏮ ⏯ ⏭, shuffle and repeat buttons sit above the prompt
and follow the player live. `/zik config` opens a pane with a preview that moves as you click. It sets the player, the
visualizer, the width, the placement, the separator and the player's name.

![The player band above the prompt: buttons, animated icon, then paused](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/band.gif)

![The /zik config pane: a preview of the band and the visualizers moving, one row per setting](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/config.gif)

## Works with your player

| Level           | What you get                                                        | Players                                         |
|-----------------|---------------------------------------------------------------------|-------------------------------------------------|
| Any player      | play/pause, next/previous, seek, volume, shuffle, the band          | anything that speaks MPRIS: VLC, Spotify, mpv…  |
| Full integration | all of the above, plus search, your playlists, playing an album, artist or track | Deezer ✅ · Spotify 🔜 · more to come 🔜 |

The first level needs no setup: start your player and jukebox finds it. Full integration knows the streaming
service, so Claude can find and start music for you instead of only driving what is already playing.

![/zik driving VLC, a player with no integration, and the band showing its track](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/band-vlc.png)

## Where it runs

| Claude Code (terminal) | Claude Desktop | Linux | Windows | macOS     |
|:----------------------:|:--------------:|:-----:|:-------:|:---------:|
| ✅                     | ✅             | ✅    | 🔜      | exploring |

![The jukebox band above the prompt in Claude Desktop, dark theme](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/claude-desktop-dark.png)

<details>
<summary>Light theme</summary>

![The jukebox band above the prompt in Claude Desktop, light theme](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/claude-desktop-light.png)

</details>

jukebox talks to players over D-Bus, so it needs Linux today. [docs/other-platforms.md](docs/other-platforms.md)
covers the Windows and macOS ports.

## Quick start

You need Linux, Node.js and a player.

1. Install the plugin:

   ```sh
   claude plugin marketplace add Malo-T/claude-jukebox
   claude plugin install jukebox@jukebox --scope user
   ```

2. Start any MPRIS player, or install a Deezer player for full integration:
   [deezer-tui](docs/deezer.md#deezer-tui) is the easiest.
3. Run `/zik doctor` in Claude. It tells you what is missing.
4. For Deezer, run `/zik player start` then `/zik login`. Then ask Claude to play something.

## Learn more

| Guide                                            | Covers                                                          |
|--------------------------------------------------|-----------------------------------------------------------------|
| [Deezer players](docs/deezer.md)                 | deezer-tui, the desktop app, signing in, the tray icon          |
| [Usage](docs/usage.md)                           | every command, MCP tools, the band, choosing a player, resume   |
| [Configuration](docs/configuration.md)           | plugin options, the `/zik config` pane and the per-machine file |
| [Troubleshooting](docs/troubleshooting.md)       | common problems and `zik doctor`                                |
| [Other platforms](docs/other-platforms.md)       | what a Windows or macOS port takes                              |
| [Contributing](CONTRIBUTING.md)                  | architecture, adding a streaming service, the demo images       |

## License

See [LICENSE](LICENSE).
