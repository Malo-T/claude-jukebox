// Errors shared by every backend, so callers can tell them apart whatever the OS.
class PlayerOffline extends Error { }

module.exports = { PlayerOffline };
