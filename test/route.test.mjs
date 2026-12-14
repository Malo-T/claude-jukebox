// Which /zik lines run the CLI and which go to the music agent.
import test from 'node:test';
import assert from 'node:assert';
import { isCommand } from '../hooks/route.ts';

const words = line => line.split(' ').filter(Boolean);

test('commands run the CLI', () => {
    for (const line of ['', 'next', 'play', 'status --json', 'seek 1:30', 'seek -10', 'vol', 'vol 40', 'shuffle on',
        'search -t album discovery', 'play-id artist 27 --top', 'login', 'player start deezer-tui', 'icons', 'config', 'config width 60', 'help'])
        assert.ok(isCommand(words(line)), line);
});

test('a typo of a command the agent cannot run stays with the CLI', () => {
    for (const line of ['doctr', 'confg', 'logni', 'playre', 'playlist']) assert.ok(isCommand(words(line)), line);
});

test('plain language goes to the agent', () => {
    for (const line of ['mets ma playlist salsa en aléatoire', 'play some jazz', 'next song please', 'vol un peu plus fort',
        'seek to the chorus', 'shuffle my salsa playlist', 'status of the player please', 'salsa', 'house', 'trap', 'jazz', 'paly', 'nxt'])
        assert.ok(!isCommand(words(line)), line);
});
