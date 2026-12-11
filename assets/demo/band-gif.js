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

function page(step, playing) {
    const glyph = icon(step, playing);
    const title = `${glyph}${glyph && ' '}${label}`;
    const dim = s => `<span class="dim">${s}</span>`;
    const buttons = ` ⏮︎  ${playing ? ' ⏸︎ ' : ' ▶︎ '} ⏭︎  ⤮ ${dim(' ⟳ ')}`;
    const band = `${buttons} ${playing ? esc(title) : dim(esc(title))}`;
    return `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#1e1e2e;color:#cdd6f4;font:16px/24px "FiraMono Nerd Font","DejaVu Sans Mono",monospace;white-space:pre;padding:16px}
.dim{opacity:.5}.g{color:#a6e3a1}.rule{color:#585b70}.b{font-weight:bold}
</style><body><span class="b">&gt;</span> joue Discovery de Daft Punk

<span class="g">●</span> C'est lancé : Discovery, en lecture aléatoire.

${band}
<span class="rule">${'─'.repeat(64)}</span>
&gt; 
<span class="rule">${'─'.repeat(64)}</span></body>`;
}

const dir = fs.mkdtempSync(path.join(process.env.CLAUDE_JOB_DIR ? path.join(process.env.CLAUDE_JOB_DIR, 'tmp') : os.tmpdir(), 'band-'));
const total = PLAY_STEPS + PAUSE_STEPS;
for (let t = 0, step = 0; t < total; t++) {
    const playing = t < PLAY_STEPS;
    if (playing) step++;
    const html = path.join(dir, `f${String(t).padStart(3, '0')}.html`);
    fs.writeFileSync(html, page(step, playing));
    execFileSync('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
        `--screenshot=${html.replace('.html', '.png')}`, '--window-size=760,224', `file://${html}`], { stdio: 'ignore' });
}
const out = path.join(__dirname, '..', 'band.gif');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(1000 / TICK_MS), '-i', path.join(dir, 'f%03d.png'),
    '-vf', 'split[a][b];[a]palettegen=max_colors=32[p];[b][p]paletteuse', '-loop', '0', out]);
fs.rmSync(dir, { recursive: true });
console.log(out, fs.statSync(out).size, 'bytes');
