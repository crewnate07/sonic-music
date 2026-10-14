import type { MusicProvider, Track } from '../types'

const API_BASE = 'https://api.jamendo.com/v3.0'
const CLIENT_ID = import.meta.env.VITE_JAMENDO_CLIENT_ID || ''

interface JamendoTrack {
  id: string
  name: string
  artist_name: string
  album_name: string
  duration: number
  image: string
  audio: string
  audiodownload: string
  audiodownload_allowed: boolean
}

interface JamendoResponse {
  headers: {
    status: string
    results_count: number
  }
  results: JamendoTrack[]
}

// Hue dari hash string (untuk visual consistency)
const hashHue = (str: string): number => {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  return Math.abs(hash) % 360
}

const toTrack = (j: JamendoTrack): Track => ({
  id: j.id,
  title: j.name,
  artist: j.artist_name,
  duration: j.duration,
  hue: hashHue(j.id + j.artist_name),
  version: 'original', // Jamendo tidak ada field version, default original
  src: j.audio,
  artwork: j.image,
  downloadUrl: j.audiodownload_allowed ? j.audiodownload : undefined,
  downloadAllowed: j.audiodownload_allowed,
})

async function fetchJamendo(endpoint: string, params: Record<string, string>, signal?: AbortSignal): Promise<JamendoResponse> {
  if (!CLIENT_ID) {
    throw new Error('VITE_JAMENDO_CLIENT_ID tidak ditemukan. Tambahkan ke file .env')
  }

  const url = new URL(`${API_BASE}${endpoint}`)
  url.searchParams.set('client_id', CLIENT_ID)
  url.searchParams.set('format', 'json')
  url.searchParams.set('audioformat', 'mp32') // VBR good quality
  url.searchParams.set('imagesize', '300')
  
  Object.entries(params).forEach(([k, v]) => {
    if (v) url.searchParams.set(k, v)
  })

  const res = await fetch(url.toString(), { signal })
  
  if (!res.ok) {
    throw new Error(`Jamendo API error: ${res.status}`)
  }

  const data: JamendoResponse = await res.json()
  
  if (data.headers.status !== 'success') {
    throw new Error('Jamendo API returned error status')
  }

  return data
}

export const jamendoProvider: MusicProvider = {
  async featured() {
    const data = await fetchJamendo('/tracks', {
      limit: '20',
      featured: '1',
      order: 'popularity_week',
    })
    return data.results.map(toTrack)
  },

  async search(q, signal) {
    if (!q.trim()) return []
    
    const data = await fetchJamendo('/tracks', {
      search: q.trim(),
      limit: '50',
      order: 'relevance',
    }, signal)
    
    return data.results.map(toTrack)
  },

  async suggest(q) {
    if (!q.trim()) return []
    
    // Jamendo autocomplete endpoint
    try {
      const url = new URL(`${API_BASE}/autocomplete`)
      url.searchParams.set('client_id', CLIENT_ID)
      url.searchParams.set('format', 'json')
      url.searchParams.set('prefix', q.trim())
      url.searchParams.set('limit', '5')
      
      const res = await fetch(url.toString())
      if (!res.ok) return []
      
      const data = await res.json()
      return data.results || []
    } catch {
      return []
    }
  },
}

export const provider: MusicProvider = jamendoProvider
