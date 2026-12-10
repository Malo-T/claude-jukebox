// What the band draws: the current track, or null when the player is off.
export type NowPlaying = { title: string; artist: string; isPlaying: boolean; isShuffled: boolean }

declare module 'claude-code' {
  interface PluginState {
    deezer: { now: NowPlaying | null }
  }
}
