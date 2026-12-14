import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { line, NAMES, SEPARATORS, styleOf } from '../hooks/separators.ts';

const require = createRequire(import.meta.url);
const settings = require('../lib/settings.js');
const plugin = JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));
const docs = fs.readFileSync(new URL('../docs/configuration.md', import.meta.url), 'utf8');

test('the separators and the name positions agree in the hooks, the settings, the plugin options and the docs', () => {
    assert.deepEqual([...SEPARATORS], settings.SEPARATORS);
    assert.deepEqual([...SEPARATORS], plugin.userConfig.separator.options);
    assert.deepEqual([...NAMES], settings.NAMES);
    assert.deepEqual([...NAMES], plugin.userConfig.separatorName.options);
    for (const name of [...SEPARATORS, ...NAMES]) assert.ok(docs.includes(`\`${name}\``), `docs/configuration.md lacks ${name}`);
    for (const s of SEPARATORS) assert.ok(styleOf(s, 'right'), s);
});

test('a rule is exactly as wide as the player', () => {
    assert.equal(line('', '─', '', 10), '─'.repeat(10));
    assert.equal(line('╭', '─', '', 10), `╭${'─'.repeat(9)}`);
    assert.equal(line('╭', '─', '╮', 10), `╭${'─'.repeat(8)}╮`);
});

test('the name sits at the left, the middle or the right of the line, which keeps its width', () => {
    assert.equal(line('╭', '─', '╮', 24, 'deezer-tui', 'left'), '╭─ deezer-tui ─────────╮');
    assert.equal(line('╭', '─', '╮', 24, 'deezer-tui', 'center'), '╭───── deezer-tui ─────╮');
    assert.equal(line('╭', '─', '╮', 24, 'deezer-tui', 'right'), '╭───────── deezer-tui ─╮');
    for (const a of ['left', 'center', 'right']) assert.equal(line('╭', '─', '╮', 30, 'vlc', a).length, 30);
});

test('none leaves the name out, a long name is cut, a narrow line drops it', () => {
    assert.equal(line('', '─', '', 8, 'vlc', 'none'), '─'.repeat(8));
    assert.equal(line('', '─', '', 12, 'a-very-long-player-name', 'left'), '─ a-very-l… ');
    assert.equal(line('', '─', '', 5, 'vlc', 'center'), '─────');
});

test('an open frame has its bar towards the middle of the screen', () => {
    const sides = p => { const f = styleOf('open', p).frame; return [f.left, f.right, f.bottom]; };
    assert.deepEqual(sides('left'), [false, true, false]);
    assert.deepEqual(sides('center'), [true, true, false]);
    assert.deepEqual(sides('right'), [true, false, false]);
    assert.equal(styleOf('box', 'left').frame.bottom, true);
});
