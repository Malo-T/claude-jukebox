# Band performance: 0.16.1 against 0.16.2

Measured on 2026-12-15. Before: `3f40d18`. After: `4cea0cb` (`perf(band)`).

## What changed

Before, every signal the band's `busctl monitor` saw, a `Position` tick included, queued a full refresh in every open
session: `node bin/zik player list` (about 60 ms of CPU and 60 MB at peak) plus four `busctl get-property` per player,
one after the other, with no merging. After:

- `hooks/signals.ts` grades signals: `Metadata`, `PlaybackStatus`, `Shuffle`, `LoopStatus` re-read the players;
  `NameOwnerChanged` lists them again; anything else is ignored.
- Signals arriving during a read fold into one more read.
- The player list from the CLI is cached until a player comes or goes or a setting changes.
- One `busctl ... GetAll` per player replaces four `get-property` calls.
- `/clear` puts back the last read with no process.
- The terminal icon's clock stops in pause, in an unfocused window and when motion is reduced.

With no music, there is nothing to save: 0 signals in 20 s at rest.

## Method

- A real `claude -p` session (Haiku) loads the plugin with `--plugin-dir` (the installed jukebox disabled) and stays
  open about 66 s while the Bash tool runs `timeout 60 tail -f /dev/null`.
- Each session has its own D-Bus session bus (`dbus-run-session`), so the sessions already open never see the fake
  player.
- A fake MPRIS player (`bench/fake-player.cjs`) emits the scenario's signals. A track change sends three
  `PropertiesChanged` within 30 ms (Metadata, PlaybackStatus, Metadata with Position), as real players do.
- Wrappers for `node` and `busctl` first in `PATH` (`bench/shim/`) log each call the band makes: wall time, user and
  system CPU, at millisecond precision, through bash's `time`.
- Figures are scaled to one minute from each session's real duration. "x 5" stands for five Claude sessions open at
  once, each with its own watcher (linear extrapolation).

| Scenario | The player |
|----------|------------|
| idle | no player on the bus |
| tracks | a track change every 10 s, no position signal |
| ticks | the same, plus a `Position` change every second (a plausible worst case for deezer-tui, not observed) |

## Results, per session and per minute

| Scenario | Version | `node zik` /min | `busctl` /min | CPU s/min | % of a core | % of a core x 5 sessions |
|----------|---------|----------------:|--------------:|----------:|------------:|-------------------------:|
| idle   | before | 1.8  | 0     | 0.145 | 0.24  | 1.2  |
| idle   | after  | 1.8  | 0     | 0.128 | 0.21  | 1.1  |
| tracks | before | 18.8 | 71.6  | 1.631 | 2.72  | 13.6 |
| tracks | after  | 2.7  | 18.1  | 0.305 | 0.51  | 2.5  |
| ticks  | before | 76.7 | 299.5 | 7.053 | 11.75 | 58.8 |
| ticks  | after  | 2.7  | 18.2  | 0.280 | 0.47  | 2.3  |

CPU divided by 5.3 for "tracks" and by 25 for "ticks". After the change the load no longer depends on position ticks.

In "idle" both versions run `zik player list` twice (session start and first prompt). Those two calls are most of
what remains in "tracks" and "ticks" after the fix (about 0.13 s), once per session.

## Unit cost and latency

| Call | Mean wall time | CPU |
|------|---------------:|----:|
| `node bin/zik player list --json` | 58 to 74 ms | about 70 ms, 60 MB at peak |
| `busctl` (get-property or GetAll) | 3 to 5 ms | 2 to 5 ms |

From these, the delay between a track change and the band's update:

- before: the node list then four `busctl` in parallel, about 70 ms. In "ticks" the queue stayed busy for
  77 x 70 ms, about 5 s per minute, and a track change could wait behind a tick;
- after: one `GetAll`, about 5 ms, no node. Position ticks are ignored and delay nothing.

## Not measured

- **The animated terminal icon.** `claude -p` draws no band. From the code: before, it redrew 6.25 times per second as
  soon as a track was loaded, even in pause; after, only while playing in a focused window with motion allowed.
- **Each session's `busctl monitor`.** It blocks on read and is not in the totals; both versions have it.
- **deezer-tui's real signal rate.** The "ticks" scenario assumes it.
- **The MCP server.** Unchanged: one D-Bus connection per tool call, idle in between.

## Running it again

Needs `claude`, `dbus-run-session`, `busctl`, Python 3, and `npm install` done at the repository root. It costs six
short Haiku sessions.

```sh
cd work/bench
./prepare.sh 3f40d18 4cea0cb   # any two commits; extracted into versions/ (git-ignored)
./all.sh                       # about 4 minutes
./analyze.py                   # the table above; --json for the raw figures
```

`run.sh <before|after> <label> <seconds> <ticks 0|1> <track every N s> [no-player]` runs a single measurement. Logs
go to `logs/` (git-ignored).
