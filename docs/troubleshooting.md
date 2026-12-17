# Troubleshooting

Start with `zik doctor` (or `/zik doctor`): it checks each player's launcher and whether the player answers.

| Symptom | What to do |
|---------|------------|
| "No player is running" | `zik play` starts the default player; `zik player start` does the same by hand. `zik doctor` lists which are installed. |
| The band is empty | No player has a track loaded, or you ran `zik hide` (`zik show` brings it back), or the player is a browser (see [Per-machine file](configuration.md#per-machine-file)). |
| A command reaches the wrong player | `zik player list` shows what is on the bus; `zik player use <player>` fixes the target. |
| `zik doctor` reports a player that is not signed in | `zik login <player>`, see [Sign in](deezer.md#sign-in). |
| deezer-tui finds no playlist, album, artist or mix, or says its Deezer session has most likely expired | deezer-tui never renews its session: hours after its start, your playlist list and every album, artist and mix come back empty. `zik player quit`, then `zik player start`. |
| "cannot reach the D-Bus session bus" | The shell or the Claude Code session has no `DBUS_SESSION_BUS_ADDRESS`, as over SSH or in a bare TTY. Start Claude Code from the desktop session, or export the address from it, then restart Claude Code: the MCP server stays up but keeps the environment it started with. |
| `zik` stops with a Linux-only message | jukebox runs on Linux only for now, see [Other platforms](other-platforms.md). |
