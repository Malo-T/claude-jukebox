// Draws the README images from fake sessions: no player runs, nothing is recorded.
// Needs google-chrome and ffmpeg. Run from anywhere: node assets/demo/build.js [scene...] (default: all)
// Writes into assets/; the images are committed on the orphan `assets` branch, not on main.
const path = require('path');
const fs = require('fs');
const { say, screen, png, gif } = require('./render');

const out = name => path.join(__dirname, '..', name);
const W = 80; // terminal width of the session scenes

// Plays for `steps` ticks of 160 ms from `from`, as the band's timer does.
const playing = (base, b, steps, from = 1) =>
    Array.from({ length: steps }, (_, i) => [screen({ ...base, band: { ...b, step: from + i } }), 160]);

const scenes = {
    // The band alone: play, then pause.
    'band.gif'() {
        const lines = [...say.user('play Discovery by Daft Punk'), ...say.claude('Playing Discovery, shuffled.')];
        const base = { cols: 64, lines };
        const b = { label: 'One More Time — Daft Punk', icon: process.env.ICON || 'braille' };
        gif([...playing(base, b, 24), ...Array.from({ length: 10 }, () => [screen({ ...base, band: { ...b, step: 24, playing: false } }), 160])],
            out('band.gif'));
    },

    // A request in plain words: the prompt is typed, Claude calls the tools, the band appears and plays.
    'hero.gif'() {
        const ask = 'play my UK Garage playlist';
        const frames = [];
        for (let i = 0; i <= ask.length; i += 2) frames.push([screen({ cols: W, lines: [], input: ask.slice(0, i), cursor: true }), 70]);
        frames.push([screen({ cols: W, lines: [], input: ask, cursor: true }), 600]);
        const user = say.user(ask);
        const lists = say.tool('jukebox - my_playlists (MCP)', ['UK Garage (212 tracks), Salsa selection (148 tracks), +9 more']);
        const plays = say.tool('jukebox - play (MCP)(type: "playlist", id: "908622995")', ['▶ Re-Rewind — Artful Dodger']);
        const reply = say.claude('Playing your UK Garage playlist, starting with Re-Rewind by Artful Dodger.');
        frames.push([screen({ cols: W, lines: [...user, ...say.thinking()] }), 900]);
        frames.push([screen({ cols: W, lines: [...user, ...lists, ...say.thinking()] }), 900]);
        frames.push([screen({ cols: W, lines: [...user, ...lists, ...plays] }), 700]);
        const base = { cols: W, lines: [...user, ...lists, ...plays, ...reply] };
        frames.push(...playing(base, { label: 'Re-Rewind — Artful Dodger' }, 30));
        frames.push([screen({ ...base, band: { label: 'Re-Rewind — Artful Dodger', step: 30 } }), 1500]);
        gif(frames, out('hero.gif'));
    },

    // A request handed to the small `music` agent.
    'ask.png'() {
        png(screen({
            cols: W,
            lines: [
                ...say.user("play Black Sabbath's top tracks"),
                ...say.tool("music(Play Black Sabbath's top tracks)", ['Done (2 tool uses · 4.1k tokens · 5s)']),
                ...say.claude("Black Sabbath's top tracks are playing, starting with Paranoid."),
            ],
            band: { label: 'Paranoid — Black Sabbath', step: 7 },
        }), out('ask.png'));
    },

    // /zik commands: output straight from the CLI, no model turn.
    'zik.png'() {
        png(screen({
            cols: W,
            lines: [
                ...say.slash('/zik search -t album discovery', [
                    '302127    Discovery — Daft Punk (14 tracks)',
                    '11674502  Discovery — Electric Light Orchestra (9 tracks)',
                    '12279556  Discovery (Remastered 2015) — Mike Oldfield (13 tracks)',
                ]),
                ...say.slash('/zik play-id album 302127', ['▶ One More Time — Daft Punk']),
                ...say.slash('/zik next', ['▶ Aerodynamic — Daft Punk']),
            ],
            band: { label: 'Aerodynamic — Daft Punk', step: 4 },
        }), out('zik.png'));
    },

    // A player with no integration: VLC, driven over MPRIS only.
    'band-vlc.png'() {
        png(screen({
            cols: W,
            lines: [
                ...say.slash('/zik player list', ['deezer-tui', 'vlc (generic)']),
                ...say.slash('/zik player use vlc', ['driving vlc']),
                ...say.slash('/zik status', ['▶ Playing  So What — Miles Davis', '   Kind of Blue  3:12 / 9:22  vol 60%']),
            ],
            band: { label: 'So What — Miles Davis', step: 11 },
        }), out('band-vlc.png'));
    },
};

const wanted = process.argv.slice(2);
for (const name of wanted.length ? wanted : Object.keys(scenes)) {
    if (!scenes[name]) { console.error(`unknown scene ${name}; known: ${Object.keys(scenes).join(', ')}`); process.exit(1); }
    scenes[name]();
    console.log(out(name), fs.statSync(out(name)).size, 'bytes');
}
