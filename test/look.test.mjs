import test from 'node:test';
import assert from 'node:assert/strict';
import { look } from '../hooks/look.ts';

test('every button is a glyph between one space each side, a two-cell glyph taking the right one', () => {
  const { pad } = look('terminal');
  assert.equal(pad('⏮\uFE0E'), ' ⏮\uFE0E ');
  assert.equal(pad('⟳'), ' ⟳ ');
  assert.equal(pad('⟳¹'), ' ⟳¹');
});

test('the terminal keeps the right space of the shuffle button, the desktop drops it', () => {
  assert.equal(look('terminal').padShuffle('⤮'), ' ⤮ ');
  assert.equal(look('desktop').padShuffle('⤮'), ' ⤮');
});
