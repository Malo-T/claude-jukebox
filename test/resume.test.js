const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-state-'));
process.env.XDG_STATE_HOME = dir;
const resume = require('../lib/resume');

const status = { title: 'One More Time', artist: 'Daft Punk', album: 'Discovery', position: 95, duration: 320, link: 'https://www.deezer.com/track/3135556' };

test('save then load keeps the track and the position', () => {
    assert.equal(resume.load(), null);
    assert.equal(resume.save(status), true);
    const last = resume.load();
    assert.equal(last.track, '3135556');
    assert.equal(last.position, 95);
    assert.equal(path.dirname(resume.file()), path.join(dir, 'jukebox'));
});

test('a status without a track link or title is not saved', () => {
    assert.equal(resume.save({ ...status, link: null }), false);
    assert.equal(resume.save({ ...status, title: null }), false);
    assert.equal(resume.load().track, '3135556');
});

test('the queue is kept only while its current entry is the saved track', () => {
    const queue = { tracks: [{ SNG_ID: '1' }, { SNG_ID: '3135556' }], index: 1 };
    resume.save(status, queue);
    assert.deepEqual(resume.load().queue, queue);
    // A save with no fresh queue (a status that did not wait for it) keeps the one saved for the same track.
    resume.save(status);
    assert.deepEqual(resume.load().queue, queue);
    // Another track of that queue moves its index; a track outside it drops it.
    resume.save({ ...status, link: 'https://www.deezer.com/track/1' });
    assert.equal(resume.load().queue.index, 0);
    resume.save({ ...status, link: 'https://www.deezer.com/track/42' });
    assert.equal(resume.load().queue, undefined);
    resume.save(status, queue);
    // A fresh queue read a moment after the track changed is set on the saved track.
    resume.save(status, { ...queue, index: 0 });
    assert.equal(resume.load().queue.index, 1);
});

test('seekTarget skips the first seconds and the very end', () => {
    assert.equal(resume.seekTarget({ position: 95, duration: 320 }), 95);
    assert.equal(resume.seekTarget({ position: 3, duration: 320 }), 0);
    assert.equal(resume.seekTarget({ position: 318, duration: 320 }), 0);
    assert.equal(resume.seekTarget({ position: 95 }), 95);
});

const seek = require('../lib/seek');

test('seek parses seconds, times and shifts, and stays inside the track', () => {
    assert.equal(seek.parse('90', 10, 200), 90);
    assert.equal(seek.parse('1:30', 10, 200), 90);
    assert.equal(seek.parse('1:02:03', 0, 9999), 3723);
    assert.equal(seek.parse('+10', 50, 200), 60);
    assert.equal(seek.parse('-10', 5, 200), 0);
    assert.equal(seek.parse('500', 10, 200), 200);
    assert.equal(seek.parse('30', 10, 0), 30);
    assert.throws(() => seek.parse('soon', 0, 200), /position must be/);
    assert.throws(() => seek.parse(undefined, 0, 200), /position must be/);
});
