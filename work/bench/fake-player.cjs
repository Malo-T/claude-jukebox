// Fake MPRIS player for the band benchmark: owns org.mpris.MediaPlayer2.benchplayer and emits signals.
// Usage: node fake-player.cjs <node_modules dir> <seconds> <position:0|1> <trackEvery seconds>
const dbus = require(require('path').join(process.argv[2], 'dbus-next'));
const { Interface, property, ACCESS_READ, ACCESS_READWRITE } = dbus.interface;
const { Variant } = dbus;
const [secs, positionTicks, trackEvery] = [Number(process.argv[3]), process.argv[4] === '1', Number(process.argv[5])];

class Root extends Interface {}
Root.configureMembers({ properties: { Identity: { signature: 's', access: ACCESS_READ } } });
class Player extends Interface {
  constructor() { super('org.mpris.MediaPlayer2.Player'); this._n = 1; this._pos = 0n; this._status = 'Playing'; }
  get Metadata() { return { 'xesam:title': new Variant('s', `Track ${this._n}`), 'xesam:artist': new Variant('as', ['Bench']) }; }
  get PlaybackStatus() { return this._status; }
  get Shuffle() { return false; } set Shuffle(_) {}
  get LoopStatus() { return 'None'; } set LoopStatus(_) {}
  get Position() { return this._pos; }
  get Volume() { return 1; }
}
Player.configureMembers({ properties: {
  Metadata: { signature: 'a{sv}', access: ACCESS_READ }, PlaybackStatus: { signature: 's', access: ACCESS_READ },
  Shuffle: { signature: 'b', access: ACCESS_READWRITE }, LoopStatus: { signature: 's', access: ACCESS_READWRITE },
  Position: { signature: 'x', access: ACCESS_READ }, Volume: { signature: 'd', access: ACCESS_READ },
} });

(async () => {
  const bus = dbus.sessionBus();
  await bus.requestName(process.env.FAKE_NAME || 'org.mpris.MediaPlayer2.benchplayer', 0);
  const root = new Root('org.mpris.MediaPlayer2'); root.Identity = 'bench';
  const player = new Player();
  bus.export('/org/mpris/MediaPlayer2', root);
  bus.export('/org/mpris/MediaPlayer2', player);
  let t = 0;
  const timer = setInterval(() => {
    t++;
    if (positionTicks) { player._pos = BigInt(t) * 1000000n; Interface.emitPropertiesChanged(player, { Position: player._pos }, []); }
    if (trackEvery && t % trackEvery === 0) {
      // A track change as players send it: the metadata, then the status, a few ms apart.
      player._n++; player._pos = 0n;
      Interface.emitPropertiesChanged(player, { Metadata: player.Metadata }, []);
      setTimeout(() => Interface.emitPropertiesChanged(player, { PlaybackStatus: 'Playing' }, []), 5);
      setTimeout(() => Interface.emitPropertiesChanged(player, { Metadata: player.Metadata, Position: 0n }, []), 30);
    }
    if (t >= secs) { clearInterval(timer); bus.disconnect(); }
  }, 1000);
})();
