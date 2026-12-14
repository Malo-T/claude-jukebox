// Draws fake Claude Code sessions as HTML, then shoots them with headless Chrome (PNG) and joins them with ffmpeg (GIF).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { stripTypeScriptTypes } = require('module');

// The band's real icon frames, taken from hooks/visualizer.ts.
const src = fs.readFileSync(path.join(__dirname, '../../hooks/visualizer.ts'), 'utf8');
const code = stripTypeScriptTypes(
    src.slice(src.indexOf('type IconFrame'), src.indexOf('export const DEFAULT_ICON')).replace(/^export /gm, ''));
const { ICONS } = new Function(`${code}; return { ICONS }`)();

// Terminal look: Ghostty defaults (JetBrains Mono, #282c34). A terminal puts every character in its own fixed-width
// cell whatever font the glyph comes from, so do the same instead of trusting the font metrics.
const CELL = 9.6, LINE = 24, PAD = 16;
const FONT_FILE = process.env.FONT_FILE; // optional path to JetBrainsMono-Regular.ttf
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const seg = new Intl.Segmenter();
// Line-drawing characters are drawn with borders over the whole line height: the font's glyphs are shorter than a
// line, which leaves a gap between a corner and the bar under it that a real terminal does not show.
const LINES = { '─': 'h', '│': 'v', '╭': 'tl' };
const cells = (s, cls = '') => [...seg.segment(s)].map(({ segment: c }) =>
    c === ' ' ? ' ' : LINES[c] ? `<i class="${[cls, 'bx', LINES[c]].filter(Boolean).join(' ')}"> </i>`
        : `<i${cls ? ` class="${cls}"` : ''}>${esc(c)}</i>`).join('');

// A line is a string or a list of [text, class] runs.
const line = l => (typeof l === 'string' ? [[l]] : l).map(([t, cls]) => cells(t, cls)).join('');

// Chat transcript pieces, in Claude Code's layout.
const say = {
    user: text => [[['> ', 'b'], [text, 'u']], ''],
    slash: (cmd, out) => [[['> ', 'b'], [cmd, 'u']], ...out.map((o, i) => [[i ? '     ' : '  ⎿  ', 'dim'], [o]]), ''],
    tool: (call, out) => [[['● ', 'g'], [call, 'b']], ...out.map((o, i) => [[i ? '     ' : '  ⎿  ', 'dim'], [o, 'dim']]), ''],
    claude: text => [[['● '], [text]], ''],
    thinking: () => [[['✻ Thinking…', 'o']], ''],
};

// The band: its separator (`open` by default, placed right: a top line and a bar on the left), then buttons, repeat, icon, title; placement right.
// Returns its lines.
function band({ cols, width = 50, step = 0, playing = true, label, icon = 'braille', separator = 'open', player = 'deezer-tui' }) {
    const glyph = ICONS[icon](step, playing);
    const dim = playing ? '' : 'dim';
    const buttons = ` ⏮︎  ${playing ? '⏸︎' : '▶︎'}  ⏭︎  ⤮  `;
    const bar = separator === 'open' ? `${cells('│', 'dim')} ` : '';
    const row = `${' '.repeat(cols - width)}${bar}${cells(buttons)}${cells('⟳', 'dim')}  ${cells(glyph || ' ', dim)} ${cells(label, dim)}`;
    // Native Claude Code control that hides the panel; its exact position is a guess (right end of the row).
    // The rule carries the player's name, centred (the default `separatorName`).
    const tag = ` ${player} `;
    const before = Math.floor((width - tag.length) / 2);
    const beforeOpen = Math.floor((width - 1 - tag.length) / 2);
    // The top line of the open frame: its corner, then the same rule one cell shorter.
    const open = separator === 'open' ? [`${' '.repeat(cols - width)}${cells(`╭${'─'.repeat(beforeOpen)}${tag}${'─'.repeat(width - 1 - tag.length - beforeOpen)}`, 'dim')}`] : [];
    const rule = separator === 'line' ? [`${' '.repeat(cols - width)}${cells(`${'─'.repeat(before)}${tag}${'─'.repeat(width - tag.length - before)}`, 'dim')}`] : [];
    return [...rule, ...open, `<span class="row">${row}<span class="hide" style="left:${(cols - 3) * CELL}px">${cells('[-]', 'dim')}</span></span>`];
}

// A whole screen: transcript lines, optional band, then the prompt box.
function screen({ cols, lines, band: b, input = '', cursor = false }) {
    const rule = `<span class="rule">${cells('─'.repeat(cols))}</span>`;
    const body = [...lines.map(line), ...(b ? band({ cols, ...b }) : ['']), rule, `${cells('> ')}${cells(input)}${cursor ? '<i class="cur"> </i>' : ''}`, rule];
    return { cols, rows: body.length, html: `<!doctype html><meta charset="utf-8"><style>
${FONT_FILE ? `@font-face{font-family:"JetBrains Mono";src:url("file://${FONT_FILE}")}` : ''}
body{margin:0;background:#282c34;color:#fff;font:16px/${LINE}px "JetBrains Mono","FiraMono Nerd Font Mono","DejaVu Sans Mono",monospace;white-space:pre;padding:${PAD}px;box-sizing:border-box;height:100vh;display:flex;flex-direction:column;justify-content:flex-end}
div{white-space:pre}
i{font-style:normal;display:inline-block;width:${CELL}px;text-align:center;overflow:visible;white-space:pre}
.row{position:relative;display:inline-block}.hide{position:absolute;top:0}.dim{opacity:.5}.g{color:#a6e3a1}.o{color:#d7875f}
.bx{position:relative}.bx::before{content:'';position:absolute;box-sizing:border-box;border:0 solid currentColor}.h::before{left:0;right:0;top:50%;border-top-width:1px}.v::before{top:0;bottom:0;left:50%;border-left-width:1px}.tl::before{left:50%;right:0;top:50%;bottom:0;border-left-width:1px;border-top-width:1px;border-top-left-radius:6px}
.rule{color:#585b70}.b{font-weight:bold}.u{color:#c8ccd4}.cur{background:#c8ccd4}
</style><body><div>${body.join('\n')}</div></body>` }; // bottom-anchored, like a terminal
}

const tmpRoot = process.env.CLAUDE_JOB_DIR ? path.join(process.env.CLAUDE_JOB_DIR, 'tmp') : os.tmpdir();

function shoot(s, dir, rows) {
    const name = crypto.createHash('sha1').update(s.html).digest('hex').slice(0, 12);
    const png = path.join(dir, `${name}.png`);
    if (fs.existsSync(png)) return png;
    fs.writeFileSync(path.join(dir, `${name}.html`), s.html);
    execFileSync('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
        '--force-device-scale-factor=2', `--screenshot=${png}`,
        `--window-size=${Math.ceil(s.cols * CELL + 2 * PAD)},${rows * LINE + 2 * PAD}`,
        `file://${path.join(dir, `${name}.html`)}`], { stdio: 'ignore' });
    return png;
}

// One screen to a PNG.
function png(s, out) {
    const dir = fs.mkdtempSync(path.join(tmpRoot, 'demo-'));
    fs.copyFileSync(shoot(s, dir, s.rows), out);
    fs.rmSync(dir, { recursive: true });
}

// Screens with a duration each ([screen, ms]) to a looping GIF; every frame gets the height of the tallest.
function gif(frames, out) {
    const dir = fs.mkdtempSync(path.join(tmpRoot, 'demo-'));
    const rows = Math.max(...frames.map(([s]) => s.rows));
    const list = frames.map(([s, ms]) => `file '${shoot(s, dir, rows)}'\nduration ${ms / 1000}`);
    list.push(list.at(-1).split('\n')[0]); // the concat demuxer drops the last duration otherwise
    fs.writeFileSync(path.join(dir, 'list.txt'), list.join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'),
        '-vf', 'split[a][b];[a]palettegen=max_colors=48[p];[b][p]paletteuse', '-fps_mode', 'vfr', '-loop', '0', out]);
    fs.rmSync(dir, { recursive: true });
}

// A bare pane of lines (no prompt), as the settings pane shows in Claude Code.
function pane({ cols, lines }) {
    const s = screen({ cols, lines, input: '' });
    const body = lines.map(line);
    return { cols, rows: body.length, html: s.html.replace(/<body><div>[\s\S]*<\/div><\/body>/, `<body><div>${body.join('\n')}</div></body>`) };
}

module.exports = { ICONS, say, screen, pane, png, gif };
