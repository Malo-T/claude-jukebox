const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jukebox-install-'));
process.env.JUKEBOX_PLATFORM = 'win32';
const smtc = require('../lib/backend/smtc-install');

// A release server: files per path, and the paths asked for.
const files = {};
const asked = [];
const server = http.createServer((req, res) => {
    asked.push(req.url);
    if (!(req.url in files)) { res.writeHead(404).end(); return; }
    res.writeHead(200).end(files[req.url]);
});
test.before(() => new Promise(r => server.listen(0, '127.0.0.1', () => {
    process.env.JUKEBOX_RELEASES = `http://127.0.0.1:${server.address().port}`;
    r();
})));
test.after(() => server.close());

const release = `/v${smtc.version()}`;
const EXE = Buffer.from('MZ fake exe');
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
test.beforeEach(() => {
    for (const k of Object.keys(files)) delete files[k];
    asked.length = 0;
    fs.rmSync(path.join(process.env.LOCALAPPDATA, 'jukebox'), { recursive: true, force: true });
});

test('downloads the exe of this version once into LOCALAPPDATA, checked against SHA256SUMS', async () => {
    files[`${release}/jukebox-smtc.exe`] = EXE;
    files[`${release}/SHA256SUMS`] = `${'0'.repeat(64)}  other.zip\n${sha(EXE)} *jukebox-smtc.exe\n`;
    const [a, b] = await Promise.all([smtc.install(), smtc.install()]);
    assert.equal(a, path.join(process.env.LOCALAPPDATA, 'jukebox', 'bin', smtc.version(), 'jukebox-smtc.exe'));
    assert.equal(b, a);
    assert.deepEqual(fs.readFileSync(a), EXE);
    assert.equal(await smtc.install(), a);
    assert.equal(asked.length, 2);
    assert.deepEqual(fs.readdirSync(path.dirname(a)), ['jukebox-smtc.exe']);
});

test('an exe that does not match its checksum is not kept', async () => {
    files[`${release}/jukebox-smtc.exe`] = EXE;
    files[`${release}/SHA256SUMS`] = `${sha(Buffer.from('other'))}  jukebox-smtc.exe\n`;
    await assert.rejects(smtc.install(), /does not match its SHA256SUMS/);
    assert.equal(fs.existsSync(smtc.target()), false);
});

test('a release not published yet says so, and a later call tries again', async () => {
    await assert.rejects(smtc.install(), new RegExp(`jukebox-smtc.exe for ${smtc.version().replace(/\./g, '\\.')} is not published yet`));
    files[`${release}/jukebox-smtc.exe`] = EXE;
    files[`${release}/SHA256SUMS`] = `${sha(EXE)}  jukebox-smtc.exe\n`;
    assert.equal(await smtc.install(), smtc.target());
});

test('the backend runs the downloaded exe when JUKEBOX_SMTC is not set', async () => {
    const gsmtc = require('../lib/backend/gsmtc');
    delete process.env.JUKEBOX_SMTC;
    // The fake helper stands in for the exe: a script node runs, so the release serves it.
    const fake = fs.readFileSync(path.join(__dirname, '..', 'smtc', 'fake.js'));
    files[`${release}/jukebox-smtc.exe`] = fake;
    files[`${release}/SHA256SUMS`] = `${sha(fake)}  jukebox-smtc.exe\n`;
    process.env.FAKE_SMTC_STATE = path.join(process.env.LOCALAPPDATA, 'state.json');
    fs.writeFileSync(process.env.FAKE_SMTC_STATE, JSON.stringify({ players: { 'Spotify.exe': {} } }));
    assert.equal(await gsmtc.helper(), smtc.target());
    assert.deepEqual(await gsmtc.list(), ['Spotify.exe']);
});
