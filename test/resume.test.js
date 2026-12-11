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

test('seekTarget skips the first seconds and the very end', () => {
    assert.equal(resume.seekTarget({ position: 95, duration: 320 }), 95);
    assert.equal(resume.seekTarget({ position: 3, duration: 320 }), 0);
    assert.equal(resume.seekTarget({ position: 318, duration: 320 }), 0);
    assert.equal(resume.seekTarget({ position: 95 }), 95);
});
