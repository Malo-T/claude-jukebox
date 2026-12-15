import test from 'node:test';
import assert from 'node:assert/strict';
import { cellWidth, fit } from '../hooks/fit.ts';
import { insetOf, styleOf } from '../hooks/separators.ts';

test('a label that fits is kept as is', () => {
  assert.equal(fit('Pedro Navaja — Rubén Blades', 40), 'Pedro Navaja — Rubén Blades');
});

test('a long label is cut to the room, an ellipsis in the last cell', () => {
  const out = fit('Pedro Navaja — Rubén Blades', 10);
  assert.equal(out, 'Pedro Nav…');
  assert.equal(cellWidth(out), 10);
});

test('wide and combining characters are counted in cells', () => {
  assert.equal(cellWidth('東京'), 4);
  assert.equal(cellWidth('é'), 1);
  assert.ok(cellWidth(fit('東京事変 — 群青日和', 7)) <= 7);
});

test('no room leaves nothing', () => {
  assert.equal(fit('abc', 0), '');
});

test('the separator inset matches what withSeparator draws around the row', () => {
  assert.equal(insetOf(styleOf('box', 'right')), 4);
  assert.equal(insetOf(styleOf('open', 'right')), 2);
  assert.equal(insetOf(styleOf('open', 'center')), 4);
  assert.equal(insetOf(styleOf('tint', 'right')), 2);
  assert.equal(insetOf(styleOf('line', 'right')), 0);
});
