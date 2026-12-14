// Draws the README images from fake sessions: no player runs, nothing is recorded.
// Needs google-chrome and ffmpeg. Run from anywhere: node assets/demo/build.js [scene...] (default: all)
// Writes into assets/; the images are committed on the orphan `assets` branch, not on main.
const path = require('path');
const fs = require('fs');
const { ICONS, say, screen, pane, png, gif } = require('./render');

const out = name => path.join(__dirname, '..', name);
const { SEPARATORS } = require('../../lib/settings.js');
const W = 80; // terminal width of the session scenes

// Plays for `steps` ticks of 160 ms from `from`, as the band's timer does.
const playing = (base, b, steps, from = 1) =>
    Array.from({ length: steps }, (_, i) => [screen({ ...base, band: { ...b, step: from + i } }), 160]);

// The /zik config pane at animation step `step`, with the defaults of the plugin: what the real pane draws.
function configLines(step, cols) {
    const width = 50;
    const title = 'Let the Beat Control Your Body — Brodinski';
    const room = width - 15 - 1 - 2 - 1; // what the buttons and the icon leave the title
    const shown = title.length > room ? `${title.slice(0, room - 1)}…` : title;
    const pad = ' '.repeat(cols - width - 2);
    // As the pane: a column is as wide as its longest value over every row, and a row wraps after five values.
    const COLUMNS = 5;
    const rowsOf = [
        ['auto', 'deezer-tui'], ['shown', 'hidden'], ['all', 'supported'], Object.keys(ICONS),
        ['30', '40', '50', '60', '80'], ['left', 'center', 'right'], SEPARATORS, ['none', 'left', 'center', 'right'], ['left', 'right'],
    ];
    const colWidths = Array.from({ length: COLUMNS }, (_, j) => 4 + Math.max(0, ...rowsOf.flatMap((vs, r) =>
        vs.filter((_, i) => (r === 3 ? 0 : i % COLUMNS) === j).map(v => v.length))));
    const cell = (name, active, def, j) => [`${active ? `[${name}]` : ` ${name} `}${def ? '*' : ''}`.padEnd(colWidths[j]), active ? 'o' : ''];
    const row = (label, values, current, def) => Array.from({ length: Math.ceil(values.length / COLUMNS) }, (_, k) => [
        [(k ? '' : label).padEnd(12), 'dim'],
        ...values.slice(k * COLUMNS, (k + 1) * COLUMNS).map((v, j) => cell(v, v === current, v === def, j)),
    ]);
    const icons = Object.keys(ICONS);
    const visualizer = icons.map((name, i) => [
        [(i ? '' : 'Visualizer').padEnd(12), 'dim'],
        cell(name, name === 'braille', name === 'braille', 0),
        [name === 'none' ? '    ' : ICONS[name](step, true).padEnd(4), name === 'braille' ? 'o' : ''],
    ]);
    const lines = [
        [['  jukebox settings', 'b']], '',
        [['Preview', 'dim']],
        [[pad], [`╭${'─'.repeat(18)} deezer-tui ${'─'.repeat(19)}`, 'dim']],
        [[pad], ['│', 'dim'], [' ⏮︎  ⏸︎  ⏭︎  ⤮  ⟳ '], [` ${ICONS.braille(step, true)} ${shown}`]], '',
        [['Player', 'b']],
        ...row('Follow', ['auto', 'deezer-tui'], 'auto', 'auto'), '',
        ...row('Band', ['shown', 'hidden'], 'shown', 'shown'), '',
        ...row('Show', ['all', 'supported'], 'all', 'all'), '',
        [['Look', 'b']],
        ...visualizer, '',
        ...row('Width', ['30', '40', '50', '60', '80'], '50', '50'), '',
        ...row('Placement', ['left', 'center', 'right'], 'right', 'right'), '',
        ...row('Separator', SEPARATORS, 'open', 'open'), '',
        ...row('Name', ['none', 'left', 'center', 'right'], 'center', 'center'), '',
        ...row('Buttons', ['left', 'right'], 'left', 'left'), '',
        [['[ ] in use', 'dim']],
        [['* default option: pick it to clear your choice', 'dim']],
        [['changes apply at once', 'dim']],
    ];
    return lines.map(l => (l === '' ? l : [[' '], ...(typeof l === 'string' ? [[l]] : l)])); // the pane's left margin
}

const scenes = {
    // The /zik config pane: the preview and the visualizers move.
    'config.gif'() {
        const cols = 80;
        gif(Array.from({ length: 30 }, (_, i) => [pane({ cols, lines: configLines(i + 1, cols) }), 160]), out('config.gif'));
    },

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
            band: { label: 'So What — Miles Davis', step: 11, player: 'vlc' },
        }), out('band-vlc.png'));
    },
};

const wanted = process.argv.slice(2);
for (const name of wanted.length ? wanted : Object.keys(scenes)) {
    if (!scenes[name]) { console.error(`unknown scene ${name}; known: ${Object.keys(scenes).join(', ')}`); process.exit(1); }
    scenes[name]();
    console.log(out(name), fs.statSync(out(name)).size, 'bytes');
}
