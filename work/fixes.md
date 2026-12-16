# Notable fixes

Bugs whose cause is worth knowing before touching the same code. `git show <commit>` has the diff.

| Commit | Symptom | Cause | Fix |
|--------|---------|-------|-----|
| `c586d38` | Playing the album deezer-tui already held did nothing | The daemon keeps the last page; the wait accepted the snapshot that predated the command | Wait only for a snapshot sent after the command (`fresh`); test in `test/tui.test.js` (`7d6e2f7`) |
| `c62b5f0` (caught before commit) | While writing `zik login`, a test started the real desktop app with a fake token, signing the account out | The config path was fixed when the module loaded, so the test could not redirect it, and `PATH` still found the real launcher | Paths computed on each call (`config.file()`), `PATH` emptied in tests, and a check that no launcher is found without them |
| `833b6b1` | Right-click stopped working in the browser during `zik login --open` | Polling the clipboard with `wl-paste` grabbed the focus under GNOME Wayland | Read the clipboard once: Enter in a terminal, or `zik login <player> --clipboard` afterwards |
| `a26e7c9` | `zik start` opened deezer-tui in a terminal window | `b522853` launched the TUI itself, in a terminal | Start the daemon in the background, with no terminal |
| `10f44d1` | The band stayed empty after `/clear` | `/clear` raises no `session.start` | Read again while the band is empty, at most every 2 s; later replaced by putting back the last read with no process |
| `23aee05` | VLC showed "nothing loaded" and refused to seek on an untagged file | No `xesam:title` | Fall back to the file name |
| `dc5b44e` | The MCP server no longer started | Single quotes inside a single-quoted tool description: a syntax error, caught by no test | Double quotes; `test/mcp.test.mjs` now starts the server |
| `3a4ccb9` | "Play my salsa playlist" started one of two matching playlists | The agent picked the likeliest on its own | Prompt rule: list every match with its track count and ask |
| `d10153d` | Desktop buttons overlapped the title | A fixed 15-column width reserved for the buttons, too narrow where glyphs draw wider | Drop the fixed width: buttons keep their size (`flexShrink={0}`), the title takes the rest |
| `50d1932` | Desktop buttons flickered under the pointer | The plugin redrew the whole band every 160 ms to animate the icon | The icon is a `Client` module on the surface's own clock (`hooks/glyph.tsx`) |
| `a9bf5f6` | Buttons blinked after each click | A click makes the player emit signals and the band read back after 300 ms; each read rewrote the atom | Skip the write when the state is the same |
| `4cea0cb` | Each open session spent 2.7% of a core with music playing, 12% if the player emits its position every second (a scenario assumed, not observed) | Every bus signal, position ticks included, started node plus four `busctl` per player, queued without merging | Filter signals, fold bursts, one `GetAll`, list players only when one comes or goes; icon clock stops when idle. See [analyses/band-performance.md](analyses/band-performance.md) |
| `5535ccb` | Resuming a personal playlist played the album of its track | Resume always went through the track's album | Save the queue and its source playlist; restore the playlist, else the queue, else the album |
| `6485c61` | A track changed from the band or the TUI was not remembered for resume | `last.json` was written only on status reads | `zik tray` notes track and queue three seconds after each change |
| `b92f12f` | With no reachable session bus, one tool call killed the MCP server for the rest of the session, and `zik` printed a stack trace | dbus-next emits `error` on the bus object, and Node exits on an `error` event nobody listens to | `session()` in `lib/mpris.js` turns the event into a rejected call; found by `test/mcp.test.mjs` |
| `1a1d88a` | The status line (since removed) was slow | It started node on every refresh, about 80 ms and 55 MB | Read MPRIS with `busctl`; the band later took the same approach |
| _this branch_ | "Play a mix from an artist's top track" played nothing and no tool reported a failure | deezer-tui's session had expired: pages came back without tracks, `PlayFromArtist` on an empty list did nothing, and `play` returned the unchanged status | `play` in `tui.js` fails on an empty page with a restart hint; the MCP `play` waits for playback to start and fails otherwise |
