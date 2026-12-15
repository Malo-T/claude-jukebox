# Working notes

The README and `docs/` say how to use jukebox, and `CONTRIBUTING.md` says where to add a service, an icon or a
setting. This folder holds what neither covers: why the code is shaped the way it is, what was tried and dropped,
which bugs taught something, and what was measured. Read it before changing the band, the player choice, resume or
login, or before picking up an idea listed here.

| File | What it holds |
|------|---------------|
| [architecture.md](architecture.md) | the pieces, how a command and a bus signal travel through them, where state is kept |
| [decisions.md](decisions.md) | choices made, the alternatives set aside, and the reason for each |
| [pitfalls.md](pitfalls.md) | traps in the players, the bus, the mod engine, the desktop and the test setup |
| [fixes.md](fixes.md) | notable bugs: symptom, cause, fix and commit |
| [testing.md](testing.md) | what the automated tests cover, how to try things by hand, what was never tried for real |
| [ideas.md](ideas.md) | ideas not built yet, with what is already known about each |
| [analyses/login.md](analyses/login.md) | how the two Deezer players sign in, and why jukebox hands them a token instead of calling Deezer |
| [analyses/band-performance.md](analyses/band-performance.md) | CPU cost of the band before and after 0.16.2, with the method |
| [analyses/desktop-band.md](analyses/desktop-band.md) | how the Claude Desktop band was designed, and what its engine allows |
| [bench/](bench/) | the benchmark behind `band-performance.md`, to run again on other commits |

[docs/other-platforms.md](../docs/other-platforms.md) is the analysis of a Windows or macOS port; it stays in `docs/`
because users land on it from the Linux-only message.

## Keeping it useful

- Write down the reason with the decision. A choice without its reason gets undone by the next person who does not
  see the constraint.
- Say when something was only tested against a fake (daemon, bus, launcher) and never with a real player.
- Cite the commit of a fix, so the diff is one `git show` away.
- Move an idea from `ideas.md` to `decisions.md` once it is built or rejected.
- Leave out tokens, account names, playlist ids and anything else tied to one person's machine.
