#!/usr/bin/env node
// MCP server exposing the Deezer player to Claude Code over stdio.
import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const require = createRequire(import.meta.url);
const player = require('../lib/player.js');

const server = new McpServer({ name: 'deezer', version: '0.1.0' });

const text = value => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });

function tool(name, description, inputSchema, run) {
    server.registerTool(name, { description, inputSchema }, async args => {
        try {
            return text(await run(args));
        } catch (e) {
            return { ...text(e.message), isError: true };
        }
    });
}

const settle = ms => new Promise(r => setTimeout(r, ms));

tool('deezer_status', 'Current Deezer track, artist, album, play state, position, volume, shuffle and repeat, and which player app (deezer-desktop or deezer-tui) is driven.', {},
    () => player.status());

tool('deezer_playback', 'Control playback: toggle play/pause, play, pause, next or previous track. Returns the resulting status.',
    { action: z.enum(['toggle', 'play', 'pause', 'next', 'prev']) },
    async ({ action }) => {
        await player.control(action);
        await settle(800);
        return player.status();
    });

tool('deezer_set_volume', 'Set the Deezer player volume, 0 to 100.',
    { volume: z.number().min(0).max(100) },
    async ({ volume }) => { await player.setVolume(volume); return `volume ${volume}%`; });

tool('deezer_shuffle', 'Turn shuffle on or off, or toggle it when "on" is omitted.',
    { on: z.boolean().optional() },
    async ({ on }) => `shuffle ${(await player.setShuffle(on)) ? 'on' : 'off'}`);

tool('deezer_search', 'Search the Deezer catalogue. Returns ids to pass to deezer_play.',
    {
        query: z.string().min(1),
        type: z.enum(['track', 'album', 'artist', 'playlist']).default('track'),
        limit: z.number().int().min(1).max(50).default(10),
    },
    args => player.search(args));

tool('deezer_my_playlists', "List the user's own Deezer playlists with their ids.", {},
    () => player.myPlaylists());

tool('deezer_play',
    'Play a Deezer item by id, replacing the current queue. For an artist, radio=true (default) plays a mix inspired by them, radio=false their top tracks.',
    {
        type: z.enum(['track', 'album', 'playlist', 'artist']),
        id: z.string().regex(/^\d+$/),
        radio: z.boolean().optional(),
    },
    async args => {
        await player.play(args);
        await settle(2500);
        return player.status();
    });

await server.connect(new StdioServerTransport());
