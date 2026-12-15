#!/usr/bin/env node
// Stands in for jukebox-smtc.exe on Linux and in the tests (PROTOCOL.md). FAKE_SMTC_STATE is a JSON file:
// { "players": { "<id>": <status> }, "calls": [[...argv]], "events": [<watch line>] }, rewritten after each call.
const fs = require('fs');

const file = process.env.FAKE_SMTC_STATE;
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const [cmd, id, arg] = process.argv.slice(2);
state.calls = [...(state.calls || []), process.argv.slice(2)];

const out = value => { fs.writeFileSync(file, JSON.stringify(state)); process.stdout.write(JSON.stringify(value) + '\n'); };
const fail = (code, message) => { fs.writeFileSync(file, JSON.stringify(state)); process.stdout.write(JSON.stringify({ error: { code, message } }) + '\n'); process.exit(1); };

if (cmd === 'version') out({ version: 'fake', protocol: state.protocol ?? 1 });
else if (cmd === 'list') out({ players: Object.keys(state.players).map(id => ({ id })) });
else if (cmd === 'watch') { for (const e of state.events || []) process.stdout.write(JSON.stringify(e) + '\n'); }
else {
    const p = state.players[id];
    if (!p) fail('offline', `no media session for ${id}`);
    if (cmd === 'status') out(p);
    else if (cmd === 'control') {
        const next = { toggle: p.state === 'playing' ? 'paused' : 'playing', play: 'playing', pause: 'paused' }[arg];
        if (next) p.state = next;
        out({});
    }
    else if (cmd === 'seek') { p.position = Number(arg); out({}); }
    else if (cmd === 'shuffle') {
        if (p.shuffle === null) fail('unsupported', `${id} does not expose shuffle`);
        p.shuffle = arg === 'toggle' ? !p.shuffle : arg === 'on';
        out({ shuffle: p.shuffle });
    }
    else if (cmd === 'repeat') { p.repeat = arg; out({ repeat: arg }); }
    else if (cmd === 'volume') { p.volume = Number(arg); out({ volume: p.volume }); }
    else fail('usage', `unknown command ${cmd}`);
}
