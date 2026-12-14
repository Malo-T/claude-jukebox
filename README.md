# jukebox

Play music from Claude. Ask for a playlist in plain words, skip a track with `/zik next`, or click the player band
above the prompt.

![The player band above the prompt: buttons, animated icon, then paused](https://raw.githubusercontent.com/Malo-T/claude-jukebox/assets/band.gif)

> 🖼️ **Image (simulated): `assets/hero.gif`.** A session: "play my salsa playlist", the music starts, the band appears.
> Replaces the band-only gif above.

## Three ways to control it

**Ask Claude.** "play Black Sabbath's top tracks", "put on my UK Garage playlist", "skip this one". Claude picks the
right tool, or hands the request to a small `music` agent so it costs almost nothing.

> 🖼️ **Image (simulated): `assets/ask.png`.** A prompt in plain words and Claude starting the music.

**Type `/zik`.** `/zik next`, `/zik vol 40`, `/zik seek 1:30`, `/zik search -t album discovery`. These commands run
instantly, with no model turn.

> 🖼️ **Image (simulated): `assets/zik.png`.** `/zik search -t album discovery`, then `/zik next` and its instant answer.

**Click the band.** The current track, an animated icon and ⏮ ⏯ ⏭, shuffle and repeat buttons sit above the prompt
and follow the player live.

## Works with your player

| Level           | What you get                                                        | Players                                         |
|-----------------|---------------------------------------------------------------------|-------------------------------------------------|
| Any player      | play/pause, next/previous, seek, volume, shuffle, the band          | anything that speaks MPRIS: VLC, Spotify, mpv…  |
| Full integration | all of the above, plus search, your playlists, playing an album, artist or track | Deezer ✅ · Spotify 🔜 · more to come 🔜 |

The first level needs no setup: start your player and jukebox finds it. Full integration knows the streaming
service, so Claude can find and start music for you instead of only driving what is already playing.

> 🖼️ **Image (simulated): `assets/band-vlc.png`.** The band driving VLC, to show a player with no integration.

## Where it runs

| Claude Code (terminal) | Claude Desktop | Linux | Windows | macOS     |
|:----------------------:|:--------------:|:-----:|:-------:|:---------:|
| ✅                     | ✅             | ✅    | 🔜      | exploring |

> 🖼️ **Image (real capture): `assets/claude-desktop.png`.** jukebox playing in Claude Desktop.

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
| [Configuration](docs/configuration.md)           | plugin options and the per-machine file                         |
| [Troubleshooting](docs/troubleshooting.md)       | common problems and `zik doctor`                                |
| [Other platforms](docs/other-platforms.md)       | what a Windows or macOS port takes                              |
| [Contributing](CONTRIBUTING.md)                  | architecture, adding a streaming service, the demo images       |

## License

See [LICENSE](LICENSE).
