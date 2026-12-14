import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ACCENTS, SIZES } from '../hooks/desktop-icons.ts';

const settings = createRequire(import.meta.url)('../lib/settings.js');

test('the desktop settings list the same accents and sizes as the icons', () => {
  assert.deepEqual(settings.ACCENTS, Object.keys(ACCENTS));
  assert.deepEqual(settings.SIZES, Object.keys(SIZES));
});
