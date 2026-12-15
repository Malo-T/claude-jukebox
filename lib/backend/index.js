// The transport backend of this OS: what every player can do whatever the app, under one interface.
//   list()                        ids of the running players (an MPRIS bus suffix on Linux, an app id on Windows)
//   status(id)                    { state, playing, title, artist, album, position, duration (s), volume (0-100),
//                                   shuffle, repeat, link, trackId }
//   control(id, action)           toggle | play | pause | next | prev
//   seek(id, trackId, seconds)    trackId from status(); a backend without one ignores it
//   setVolume(id, 0-100), setShuffle(id, on?) → the new value, raise(id), quit(id)
//   address(id)                   what the band uses to reach the player
//   helper()                      optional: the program the band runs to reach the players (Windows)
// A call on a player that is gone rejects with PlayerOffline (lib/errors.js).
const { unsupported } = require('./unsupported');

function forPlatform(platform) {
    if (platform === 'linux') return require('./mpris');
    if (platform === 'win32') return require('./gsmtc');
    return unsupported(platform);
}

// JUKEBOX_PLATFORM=win32 tries the Windows path on Linux, with the fake helper (smtc/fake.js) as JUKEBOX_SMTC.
module.exports = { ...forPlatform(process.env.JUKEBOX_PLATFORM || process.platform), forPlatform };
