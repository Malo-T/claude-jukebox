// What the band draws: the current track, or null when the player is off.
// MPRIS LoopStatus; players may ignore writes where they allow no repeat (Flow, mixes).
export type Loop = 'None' | 'Playlist' | 'Track'
// bus: the MPRIS name of the player shown, which the buttons talk to.
// band: the settings picked with `/zik config`, which win over the plugin options.
export type BandSettings = { icon?: string; width?: number; placement?: 'left' | 'center' | 'right'; buttons?: 'left' | 'right'; players?: 'all' | 'supported'; separator?: string; name?: string; equalizer?: 'on' | 'off'; size?: 'small' | 'medium' | 'large'; accent?: string }
// canShuffle, canRepeat: false when the player does not expose the mode (Edge, Chromium); absent counts as true.
export type NowPlaying = { bus: string; title: string; artist: string; isPlaying: boolean; isShuffled: boolean; loop: Loop; canShuffle?: boolean; canRepeat?: boolean; player?: string; band?: BandSettings }

declare module 'claude-code' {
  interface PluginState {
    jukebox: { now: NowPlaying | null; preview: number; panel: number }
  }
  // The music agent's answer to a /zik request, as a transcript row.
  interface PluginComponents {
    jukebox: { reply: { text: string } }
  }
}
