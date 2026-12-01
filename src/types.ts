export type Version = 'original' | 'remix' | 'sped-up' | 'slowed' | 'live' | 'instrumental'
export interface Track { 
  id: string
  title: string
  artist: string
  duration: number
  hue: number
  version: Version
  src: string
  artwork?: string
  downloadUrl?: string
  downloadAllowed?: boolean
  youtubeId?: string
  isFullStream?: boolean
  genre?: string
}
/** Adapter: ganti MockProvider dengan klien API sungguhan tanpa mengubah UI. */
export interface MusicProvider {
  featured(): Promise<Track[]>
  search(q: string, signal?: AbortSignal): Promise<Track[]>
  suggest(q: string): Promise<string[]>
}
