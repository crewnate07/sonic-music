import type { MusicProvider, Track } from '../types'

async function fetchBridgeCatalog(params: Record<string, string>, signal?: AbortSignal): Promise<Track[]> {
  const qs = new URLSearchParams(params)
  const res = await fetch(`/api/yt-bridge?${qs.toString()}`, { signal })
  if (!res.ok) throw new Error(`Catalog error: ${res.status}`)
  const ct = res.headers.get('content-type') || ''
  if (!ct.includes('application/json')) return []
  const data = (await res.json()) as { tracks?: Track[] }
  return data.tracks ?? []
}

/** Zero-iTunes catalog provider backed by Deezer metadata via `/api/yt-bridge` + YouTube full-track playback. */
export const catalogProvider: MusicProvider = {
  async featured() {
    return fetchBridgeCatalog({ mode: 'featured', limit: '20' })
  },

  async search(q, signal) {
    if (!q.trim()) return []
    return fetchBridgeCatalog({ mode: 'search', q: q.trim(), limit: '30' }, signal)
  },

  async suggest(q) {
    if (!q.trim()) return []
    const tracks = await fetchBridgeCatalog({ mode: 'search', q: q.trim(), limit: '5' })
    return tracks.map(t => t.title)
  },
}

export const provider: MusicProvider = catalogProvider
