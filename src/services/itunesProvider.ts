import type { MusicProvider, Track } from '../types'
import { enrichTrackMetadata } from './theaudiodb'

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

// Hue dari hash string
const hashHue = (str: string): number => {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  return Math.abs(hash) % 360
}

// Artwork URL ke resolusi lebih tinggi (100x100 → 600x600)
const highResArtwork = (url: string): string => {
  return url.replace('100x100', '600x600')
}

const toTrack = async (t: iTunesTrack): Promise<Track> => {
  // Try to get HD artwork from TheAudioDB
  let finalArtwork = highResArtwork(t.artworkUrl100)
  
  try {
    const enriched = await enrichTrackMetadata(t.artistName, t.collectionName)
    // Priority: Album HQ > Album > Artist Thumb > iTunes
    finalArtwork = enriched.albumArtHQ || enriched.albumArt || enriched.artistThumb || finalArtwork
    console.log('[iTunes+AudioDB] Using artwork:', finalArtwork ? 'TheAudioDB HD' : 'iTunes fallback')
  } catch (err) {
    console.log('[iTunes+AudioDB] Enrichment failed, using iTunes artwork')
  }
  
  return {
    id: String(t.trackId),
    title: t.trackName,
    artist: t.artistName,
    duration: Math.round(t.trackTimeMillis / 1000),
    hue: hashHue(t.trackId + t.artistName),
    version: 'original',
    src: t.previewUrl || '',
    artwork: finalArtwork,
    downloadUrl: undefined,
    downloadAllowed: false,
    genre: t.primaryGenreName || undefined,
  }
}

async function fetchiTunes(params: Record<string, string>, signal?: AbortSignal): Promise<iTunesResponse> {
  const url = new URL(`${API_BASE}/search`)
  url.searchParams.set('media', 'music')
  url.searchParams.set('entity', 'song')
  url.searchParams.set('country', 'US')
  
  Object.entries(params).forEach(([k, v]) => {
    if (v) url.searchParams.set(k, v)
  })

  console.log('[iTunes API] Fetching:', url.toString()) // Debug log

  const res = await fetch(url.toString(), { signal })
  
  if (!res.ok) {
    throw new Error(`iTunes API error: ${res.status}`)
  }

  const data = await res.json()
  console.log('[iTunes API] Results:', data.resultCount, 'tracks') // Debug log
  console.log('[iTunes API] First track preview:', data.results[0]?.previewUrl) // Debug log
  
  return data
}

export const itunesProvider: MusicProvider = {
  async featured() {
    console.log('[iTunes] Featured called')
    const queries = ['Beatles', 'Taylor Swift', 'Ed Sheeran', 'Coldplay']
    const randomQuery = queries[Math.floor(Math.random() * queries.length)]
    
    console.log('[iTunes] Fetching featured with query:', randomQuery)
    
    try {
      const data = await fetchiTunes({
        term: randomQuery,
        limit: '20',
      })
      
      console.log('[iTunes] Featured success, tracks:', data.results.length)
      
      // Map tracks with enrichment (parallel)
      const tracks = await Promise.all(data.results.map(toTrack))
      return tracks
    } catch (error) {
      console.error('[iTunes] Featured failed:', error)
      throw error
    }
  },

  async search(q, signal) {
    console.log('[iTunes] Search called with query:', q)
    if (!q.trim()) return []
    
    try {
      const data = await fetchiTunes({
        term: q.trim(),
        limit: '50',
      }, signal)
      
      console.log('[iTunes] Search success, tracks:', data.results.length)
      
      // Map tracks with enrichment (parallel)
      const tracks = await Promise.all(data.results.map(toTrack))
      return tracks
    } catch (error) {
      console.error('[iTunes] Search failed:', error)
      throw error
    }
  },

  async suggest(q) {
    if (!q.trim()) return []
    
    const data = await fetchiTunes({
      term: q.trim(),
      limit: '5',
    })
    
    // Return array of track titles for autocomplete
    return data.results.map(t => t.trackName)
  },
}

export const provider: MusicProvider = itunesProvider
