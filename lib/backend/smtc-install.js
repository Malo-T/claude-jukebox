// Fetches jukebox-smtc.exe from the GitHub release of this plugin version on first use, into
// %LOCALAPPDATA%\jukebox\bin\<version>\, checked against the release's SHA256SUMS (integrity, not authenticity).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const platform = require('../platform');

const EXE = 'jukebox-smtc.exe';
// JUKEBOX_RELEASES points the tests at a local server.
const releases = () => process.env.JUKEBOX_RELEASES || 'https://github.com/Malo-T/claude-jukebox/releases/download';
const version = () => require('../../.claude-plugin/plugin.json').version;
const target = () => path.join(platform.stateDir(), 'bin', version(), EXE);

async function get(url) {
    let res;
    try { res = await fetch(url, { signal: AbortSignal.timeout(30000) }); } catch (e) {
        throw new Error(`could not download ${url}: ${e.cause?.message ?? e.message}`);
    }
    if (res.status === 404) throw new Error(`jukebox-smtc.exe for ${version()} is not published yet (${url}): try again in a few minutes, or set JUKEBOX_SMTC to a build`);
    if (!res.ok) throw new Error(`could not download ${url}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
}

// The line of SHA256SUMS that names the exe: "<hex>  jukebox-smtc.exe" (sha256sum's format, * for binary mode).
function expected(sums) {
    const line = sums.toString('utf8').split(/\r?\n/).find(l => /^[0-9a-f]{64} [ *]jukebox-smtc\.exe$/i.test(l.trim()));
    if (!line) throw new Error(`SHA256SUMS of ${version()} does not list ${EXE}`);
    return line.trim().slice(0, 64).toLowerCase();
}

let pending;
// Path of the exe, downloaded once per version; concurrent callers in one process share the download.
function install() {
    const file = target();
    if (fs.existsSync(file)) return Promise.resolve(file);
    pending ??= (async () => {
        const base = `${releases()}/v${version()}`;
        const [exe, sums] = await Promise.all([get(`${base}/${EXE}`), get(`${base}/SHA256SUMS`)]);
        const actual = crypto.createHash('sha256').update(exe).digest('hex');
        if (actual !== expected(sums)) throw new Error(`${EXE} of ${version()} does not match its SHA256SUMS: not installed`);
        // Another process (the band, the MCP server) may download at the same time: write aside, then rename.
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const part = `${file}.${process.pid}.part`;
        fs.writeFileSync(part, exe, { mode: 0o755 });
        try { fs.renameSync(part, file); } catch (e) {
            fs.rmSync(part, { force: true });
            if (!fs.existsSync(file)) throw e;
        }
        return file;
    })().finally(() => { pending = undefined; });
    return pending;
}

module.exports = { install, target, version };
