import test from 'node:test';
import assert from 'node:assert/strict';
import { pad } from '../hooks/pad.ts';

test('every terminal button is a glyph between one space each side, a two-cell glyph taking the right one', () => {
  assert.equal(pad('⏮︎'), ' ⏮︎ ');
  assert.equal(pad('⟳'), ' ⟳ ');
  assert.equal(pad('⟳¹'), ' ⟳¹');
  assert.equal(pad('◄◄', 4), ' ◄◄ ');
});
