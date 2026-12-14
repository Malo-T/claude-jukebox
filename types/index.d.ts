// What the band draws: the current track, or null when the player is off.
// MPRIS LoopStatus; players may ignore writes where they allow no repeat (Flow, mixes).
export type Loop = 'None' | 'Playlist' | 'Track'
// bus: the MPRIS name of the player shown, which the buttons talk to.
export type NowPlaying = { bus: string; title: string; artist: string; isPlaying: boolean; isShuffled: boolean; loop: Loop }

declare module 'claude-code' {
  interface PluginState {
    jukebox: { now: NowPlaying | null; frame: number; preview: number }
  }
  // The music agent's answer to a /zik request, as a transcript row.
  interface PluginComponents {
    jukebox: { reply: { text: string } }
  }
}
