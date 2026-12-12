#!/usr/bin/env node
// MCP server exposing the local music player to Claude Code over stdio.
import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const require = createRequire(import.meta.url);
const player = require('../lib/player.js');

const server = new McpServer({ name: 'jukebox', version: '0.1.0' });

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

tool('status', 'Current track, artist, album, play state, position, volume, shuffle and repeat, which player app is driven (deezer-desktop, deezer-tui, or another MPRIS player), and its capabilities: 'transport' only for a generic player, plus 'playlists' and 'play' for a supported one.', {},
    () => player.status());

tool('playback', 'Control playback: toggle play/pause, play, pause, next or previous track. Returns the resulting status.',
    { action: z.enum(['toggle', 'play', 'pause', 'next', 'prev']) },
    async ({ action }) => {
        await player.control(action);
        await settle(800);
        return player.status();
    });

tool('seek', 'Move within the current track. position is seconds ("90"), a time ("1:30") or a shift from now ("+10", "-10"), and stays inside the track. Returns the resulting status.',
    { position: z.union([z.string().min(1), z.number()]) },
    async ({ position }) => {
        await player.seek(position);
        await settle(300);
        return player.status();
    });

tool('set_volume', 'Set the player volume, 0 to 100.',
    { volume: z.number().min(0).max(100) },
    async ({ volume }) => { await player.setVolume(volume); return `volume ${volume}%`; });

tool('shuffle', 'Turn shuffle on or off, or toggle it when "on" is omitted.',
    { on: z.boolean().optional() },
    async ({ on }) => `shuffle ${(await player.setShuffle(on)) ? 'on' : 'off'}`);

tool('search', 'Search the catalogue of the current player\'s service (Deezer when none runs). Returns ids to pass to play.',
    {
        query: z.string().min(1),
        type: z.enum(['track', 'album', 'artist', 'playlist']).default('track'),
        limit: z.number().int().min(1).max(50).default(10),
    },
    args => player.search(args));

tool('my_playlists', "List the user's own playlists on the current player's service, with their ids.", {},
    () => player.myPlaylists());

tool('play',
    'Play an item by id from search or my_playlists, replacing the current queue. For an artist, radio=true (default) plays a mix inspired by them, radio=false their top tracks.',
    {
        type: z.enum(['track', 'album', 'playlist', 'artist']),
        id: z.string().min(1),
        radio: z.boolean().optional(),
    },
    async args => {
        await player.play(args);
        await settle(2500);
        return player.status();
    });

await server.connect(new StdioServerTransport());
