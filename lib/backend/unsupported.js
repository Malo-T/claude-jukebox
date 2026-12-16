// Backend for an OS with none yet: every call fails with the same message instead of a crash at load.
const reason = platform => `${platform} is not supported: jukebox drives players on Linux (MPRIS) and Windows only`;

function unsupported(platform) {
    const fail = async () => { throw new Error(reason(platform)); };
    return {
        name: 'unsupported',
        list: fail, status: fail, control: fail, seek: fail, setVolume: fail, setShuffle: fail, raise: fail, quit: fail,
        address: id => id,
    };
}

module.exports = { unsupported, reason };
