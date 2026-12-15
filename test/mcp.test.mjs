// Starts the real MCP server over stdio, away from any player: no session bus, temporary XDG dirs, empty PATH.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = join(import.meta.dirname, '..');
const tmp = mkdtempSync(join(tmpdir(), 'jukebox-mcp-'));
const client = new Client({ name: 'jukebox-test', version: '0' });

before(async () => {
    await client.connect(new StdioClientTransport({
        command: process.execPath,
        args: [join(root, 'mcp', 'server.mjs')],
        env: {
            PATH: '',
            HOME: tmp,
            XDG_CONFIG_HOME: join(tmp, 'config'),
            XDG_STATE_HOME: join(tmp, 'state'),
            DEEZER_TUI_SOCKET: join(tmp, 'none.sock'),
            DBUS_SESSION_BUS_ADDRESS: `unix:path=${join(tmp, 'no-bus')}`,
        },
        stderr: 'ignore',
    }));
});

after(async () => {
    await client.close();
    rmSync(tmp, { recursive: true, force: true });
});

test('the server starts and lists the tools the music agent is given', async () => {
    const { tools } = await client.listTools();
    const names = tools.map(t => t.name).sort();
    const agent = readFileSync(join(root, 'agents', 'music.md'), 'utf8').match(/^tools: (.*)$/m)[1];
    const given = agent.split(',').map(t => t.trim().replace('mcp__plugin_jukebox_jukebox__', '')).sort();
    assert.deepEqual(names, given);
    for (const t of tools) assert.ok(t.description, `${t.name} has a description`);
});

test('a tool with no player to reach answers with an error and the server keeps running', async () => {
    const res = await client.callTool({ name: 'status', arguments: {} });
    assert.equal(res.isError, true);
    assert.ok(res.content[0].text.length > 0);
    assert.ok((await client.listTools()).tools.length > 0);
});

test('arguments outside the schema are refused before reaching the player', async () => {
    const res = await client.callTool({ name: 'set_volume', arguments: { volume: 150 } }).catch(e => ({ isError: true, content: [{ text: e.message }] }));
    assert.equal(res.isError, true);
    assert.match(res.content[0].text, /volume/i);
});
