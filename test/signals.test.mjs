import test from 'node:test';
import assert from 'node:assert/strict';
import { LIST, STATE, levelOf } from '../hooks/signals.ts';

const changed = (iface, props, invalidated = []) => JSON.stringify({
  type: 'signal', member: 'PropertiesChanged', path: '/org/mpris/MediaPlayer2',
  payload: { type: 'sa{sv}as', data: [iface, props, invalidated] },
});
const PLAYER = 'org.mpris.MediaPlayer2.Player';

test('a position tick or a volume change does not refresh the band', () => {
  assert.equal(levelOf(changed(PLAYER, { Position: { type: 'x', data: 5000000 } })), 0);
  assert.equal(levelOf(changed(PLAYER, { Volume: { type: 'd', data: 0.5 } })), 0);
  assert.equal(levelOf(changed('org.mpris.MediaPlayer2', { CanRaise: { type: 'b', data: true } })), 0);
});

test('a new track, play/pause, shuffle or repeat re-reads the players, and only them', () => {
  assert.equal(levelOf(changed(PLAYER, { Metadata: {}, Position: {} })), STATE);
  assert.equal(levelOf(changed(PLAYER, { PlaybackStatus: { type: 's', data: 'Paused' } })), STATE);
  assert.equal(levelOf(changed(PLAYER, {}, ['LoopStatus'])), STATE);
});

test('a player coming or going, or a line that does not parse, lists the players again', () => {
  assert.equal(levelOf(JSON.stringify({ type: 'signal', member: 'NameOwnerChanged', payload: { data: ['org.mpris.MediaPlayer2.vlc', '', ':1.4'] } })), LIST);
  assert.equal(levelOf('{"type":"sig'), LIST);
});
