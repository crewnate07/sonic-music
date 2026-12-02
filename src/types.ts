export type Version = 'original' | 'remix' | 'sped-up' | 'slowed' | 'live' | 'instrumental'
export type TrackSource = 'itunes' | 'youtube' | 'radio' | 'local' | 'bridge' | 'ai'

export interface Track {
  id: string
  title: string
  artist: string
  album?: string
  duration: number
  hue: number
  version: Version
  src: string
  /** High-res artwork (600x600 / HD) for NowPlaying & Featured cards. */
  artwork?: string
  /** Lightweight thumbnail (100x100 / 200x200) for scrolling TrackRow lists. */
  thumb?: string
  downloadUrl?: string
  downloadAllowed?: boolean
  youtubeId?: string
  isFullStream?: boolean
  genre?: string
  /** Provenance badge shown in QueueDrawer (e.g. 'YouTube', 'Radio', 'ListenBrainz', 'Deezer', 'Local'). */
  source?: TrackSource
  sourceLabel?: string
}

/** Adapter: ganti MockProvider dengan klien API sungguhan tanpa mengubah UI. */
export interface MusicProvider {
  featured(): Promise<Track[]>
  search(q: string, signal?: AbortSignal): Promise<Track[]>
  suggest(q: string): Promise<string[]>
}
