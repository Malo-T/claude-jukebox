// What the band draws: the current track, or null when the player is off.
// MPRIS LoopStatus; Deezer ignores writes where it allows no repeat (Flow, mixes).
export type Loop = 'None' | 'Playlist' | 'Track'
export type NowPlaying = { title: string; artist: string; isPlaying: boolean; isShuffled: boolean; loop: Loop }

declare module 'claude-code' {
  interface PluginState {
    deezer: { now: NowPlaying | null }
  }
}
