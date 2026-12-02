import type { MusicProvider, Track } from '../types'

const API_BASE = 'https://itunes.apple.com'

interface iTunesTrack {
  trackId: number
  trackName: string
  artistName: string
  collectionName: string
  trackTimeMillis: number
  artworkUrl100: string
  previewUrl: string
  primaryGenreName: string
  releaseDate: string
}

interface iTunesResponse {
  resultCount: number
  results: iTunesTrack[]
}

const hashHue = (str: string): number => {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  return Math.abs(hash) % 360
}

/** 600x600 for NowPlaying / Featured; keep 100x100 as `thumb` for scrolling TrackRow lists. */
const highResArtwork = (url: string): string => url.replace('100x100', '600x600')

const toTrack = (t: iTunesTrack): Track => ({
  id: String(t.trackId),
  title: t.trackName,
  artist: t.artistName,
  album: t.collectionName || undefined,
  duration: Math.round(t.trackTimeMillis / 1000),
  hue: hashHue(t.trackId + t.artistName),
  version: 'original',
  src: t.previewUrl || '',
  thumb: t.artworkUrl100 || undefined,
  artwork: t.artworkUrl100 ? highResArtwork(t.artworkUrl100) : undefined,
  downloadUrl: undefined,
  downloadAllowed: false,
  genre: t.primaryGenreName || undefined,
  source: 'itunes',
  sourceLabel: 'iTunes',
})

async function fetchiTunes(params: Record<string, string>, signal?: AbortSignal): Promise<iTunesResponse> {
  const url = new URL(`${API_BASE}/search`)
  url.searchParams.set('media', 'music')
  url.searchParams.set('entity', 'song')
  url.searchParams.set('country', 'US')

  Object.entries(params).forEach(([k, v]) => {
    if (v) url.searchParams.set(k, v)
  })

  const res = await fetch(url.toString(), { signal })
  if (!res.ok) throw new Error(`iTunes API error: ${res.status}`)
  return res.json()
}

export const itunesProvider: MusicProvider = {
  async featured() {
    const queries = ['Beatles', 'Taylor Swift', 'Ed Sheeran', 'Coldplay']
    const randomQuery = queries[Math.floor(Math.random() * queries.length)]
    const data = await fetchiTunes({ term: randomQuery, limit: '20' })
    return data.results.map(toTrack)
  },

  async search(q, signal) {
    if (!q.trim()) return []
    const data = await fetchiTunes({ term: q.trim(), limit: '40' }, signal)
    return data.results.map(toTrack)
  },

  async suggest(q) {
    if (!q.trim()) return []
    const data = await fetchiTunes({ term: q.trim(), limit: '5' })
    return data.results.map(t => t.trackName)
  },
}

export const provider: MusicProvider = itunesProvider
