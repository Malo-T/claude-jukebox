// Draws assets/band.gif: a fake Claude Code session with the jukebox band, built from the real icon
// frames of hooks/band.tsx. No player is involved (play, pause, play on a timer).
// Needs google-chrome and ffmpeg; run from anywhere: node assets/demo/band-gif.js [icon]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { stripTypeScriptTypes } = require('module');

const src = fs.readFileSync(path.join(__dirname, '../../hooks/band.tsx'), 'utf8');
const code = stripTypeScriptTypes(
    src.slice(src.indexOf('type IconFrame'), src.indexOf('export const DEFAULT_ICON')).replace(/^export /gm, ''));
const { ICONS } = new Function(`${code}; return { ICONS }`)();
const icon = ICONS[process.argv[2] || 'braille'];

const TICK_MS = 160, PLAY_STEPS = 24, PAUSE_STEPS = 10;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const label = 'One More Time — Daft Punk';

// Terminal look: Ghostty defaults (JetBrains Mono, #282c34). A terminal puts every character in its own
// fixed-width cell whatever font the glyph comes from, so do the same instead of trusting the font metrics.
// FONT_FILE (optional): path to JetBrainsMono-Regular.ttf.
const seg = new Intl.Segmenter();
const cells = (s, cls = '') => [...seg.segment(s)].map(({ segment: c }) =>
    c === ' ' ? ' ' : `<i${cls ? ` class="${cls}"` : ''}>${esc(c)}</i>`).join('');
const BODY_COLUMNS = 64, BAND_COLUMNS = 50;
const FONT_FILE = process.env.FONT_FILE;

function page(step, playing) {
    const glyph = icon(step, playing);
    const cls = playing ? '' : 'dim';
    const buttons = ` ⏮︎  ${playing ? '⏸︎' : '▶︎'}  ⏭︎  ⤮  `;
    // Default config: placement right, 50 columns wide, in a 64-column body.
    const band = `${' '.repeat(BODY_COLUMNS - BAND_COLUMNS)}${cells(buttons)}${cells('⟳', 'dim')}  ${cells(glyph || ' ', cls)} ${cells(label, cls)}`;
    // Native Claude Code control that hides the panel; its exact position is a guess (right end of the row).
    const hide = `<span class="hide">${cells('[-]', 'dim')}</span>`;
    return `<!doctype html><meta charset="utf-8"><style>
${FONT_FILE ? `@font-face{font-family:"JetBrains Mono";src:url("file://${FONT_FILE}")}` : ''}
body{margin:0;background:#282c34;color:#fff;font:16px/24px "JetBrains Mono","FiraMono Nerd Font Mono","DejaVu Sans Mono",monospace;white-space:pre;padding:16px}
i{font-style:normal;display:inline-block;width:9.6px;text-align:center;overflow:visible;white-space:pre}
.row{position:relative;display:inline-block}.hide{position:absolute;left:${(BODY_COLUMNS - 3) * 9.6}px;top:0}.dim{opacity:.5}.g{color:#a6e3a1}.rule{color:#585b70}.b{font-weight:bold}
</style><body>${cells('>', 'b')} ${cells('play Discovery by Daft Punk')}

${cells('●', 'g')} ${cells('Playing Discovery, shuffled.')}

<span class="row">${band}${hide}</span>
<span class="rule">${cells('─'.repeat(BODY_COLUMNS))}</span>
${cells('> ')}
<span class="rule">${cells('─'.repeat(BODY_COLUMNS))}</span></body>`;
}

const dir = fs.mkdtempSync(path.join(process.env.CLAUDE_JOB_DIR ? path.join(process.env.CLAUDE_JOB_DIR, 'tmp') : os.tmpdir(), 'band-'));
const total = PLAY_STEPS + PAUSE_STEPS;
for (let t = 0, step = 0; t < total; t++) {
    const playing = t < PLAY_STEPS;
    if (playing) step++;
    const html = path.join(dir, `f${String(t).padStart(3, '0')}.html`);
    fs.writeFileSync(html, page(step, playing));
    execFileSync('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
        `--screenshot=${html.replace('.html', '.png')}`, '--window-size=648,224', `file://${html}`], { stdio: 'ignore' });
}
const out = path.join(__dirname, '..', 'band.gif');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(1000 / TICK_MS), '-i', path.join(dir, 'f%03d.png'),
    '-vf', 'split[a][b];[a]palettegen=max_colors=32[p];[b][p]paletteuse', '-loop', '0', out]);
fs.rmSync(dir, { recursive: true });
console.log(out, fs.statSync(out).size, 'bytes');
