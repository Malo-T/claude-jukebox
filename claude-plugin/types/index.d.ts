// What the band draws: the current track, or null when the player is off.
// MPRIS LoopStatus; Deezer ignores writes where it allows no repeat (Flow, mixes).
export type Loop = 'None' | 'Playlist' | 'Track'
// bus: the MPRIS name of the player shown, which the buttons talk to.
export type NowPlaying = { bus: string; title: string; artist: string; isPlaying: boolean; isShuffled: boolean; loop: Loop }

declare module 'claude-code' {
  interface PluginState {
    deezer: { now: NowPlaying | null }
  }
}
