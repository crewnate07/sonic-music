import { provider } from './itunesProvider'
import {
  diversifyTracks,
  extractArtistAndTitle,
  findSeedCluster,
  normArtist,
  normTitle,
  shuffleArr,
} from './tasteEngine'
import type { Track } from '../types'

export type RadioVibe = 'all' | 'artist' | 'discover' | 'chill' | 'upbeat'

export const RADIO_VIBES: { id: RadioVibe; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'artist', label: 'Artist' },
  { id: 'discover', label: 'Discover' },
  { id: 'chill', label: 'Chill' },
  { id: 'upbeat', label: 'Upbeat' },
]

export const fisherYates = shuffleArr

const CHILL_FALLBACK = ['Cigarettes After Sex', 'Mazzy Star', 'Brian Eno', 'Øneheart', 'Nils Frahm', 'Grouper']
const UPBEAT_FALLBACK = ['Daft Punk', 'Justice', 'Fred again..', 'Disclosure', 'The Weeknd', 'Tame Impala']

async function safeSearch(q: string, signal?: AbortSignal): Promise<Track[]> {
  try {
    return await provider.search(q, signal)
  } catch {
    return []
  }
}

export interface RadioResult {
  tracks: Track[]
  reason: string
}

/**
 * Queries Sonic's Vercel Serverless Deezer Collaborative Filtering endpoint (`/api/radio`).
 * Returns genuine human co-listening matches for ANY artist — mainstream OR underground
 * (e.g. Cult Member -> WIV, Snow Strippers, timesgone, HKLS) with zero YouTube tag spam!
 */
async function fetchCollaborativeRadio(
  artist: string,
  title: string,
  vibe: RadioVibe,
  signal?: AbortSignal,
): Promise<RadioResult | null> {
  try {
    const url = `/api/radio?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(title)}&vibe=${encodeURIComponent(vibe)}`
    const res = await fetch(url, { signal })
    if (!res.ok) return null
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) return null
    const data = (await res.json()) as { tracks?: Track[]; reason?: string }
    if (!data.tracks?.length) return null
    return { tracks: data.tracks, reason: data.reason || `Radio · ${artist}` }
  } catch {
    return null
  }
}

/**
 * Collaborative-Filtering Infinite Radio Engine:
 * 1) Primary: Real Deezer Collaborative Filtering Radio + Related Artists (`/api/radio`) —
 *    handles mainstream AND ultra-niche/underground artists cleanly with ZERO mood swings!
 * 2) Fallback (local Vite dev without serverless): Curated cluster & genre matching via iTunes.
 * Never uses raw YouTube uploader tags (which often contain spam like "Vibe Music" or "Hotel Room lyrics").
 */
export async function fetchRadioTracks(
  seed: Track,
  vibe: RadioVibe,
  excludeTracks: readonly Track[],
  _activeYouTubeId?: string,
  signal?: AbortSignal,
): Promise<RadioResult> {
  const { artist: seedArtist, title: seedTitle } = extractArtistAndTitle(seed)
  const seedTitleCore = normTitle(seedTitle)
  const seedArtistKey = normArtist(seedArtist)

  const excludeIds = new Set(excludeTracks.map(t => t.id))
  excludeIds.add(seed.id)
  const excludeTitles = new Set(excludeTracks.map(t => normTitle(t.title)).filter(Boolean))
  if (seedTitleCore) excludeTitles.add(seedTitleCore)

  const filterAndDiversify = (candidates: Track[], maxPerArtist: number): Track[] => {
    const clean = candidates.filter(t => {
      const tn = normTitle(t.title)
      if (!tn) return false
      if (seedTitleCore.length >= 4 && (tn.includes(seedTitleCore) || seedTitleCore.includes(tn))) {
        return false
      }
      if (vibe === 'discover' && normArtist(extractArtistAndTitle(t).artist) === seedArtistKey) {
        return false
      }
      return true
    })
    return diversifyTracks(shuffleArr(clean), {
      maxPerArtist,
      limit: 16,
      excludeIds,
      excludeTitles,
    })
  }

  // 1. Primary: Real Collaborative Filtering via `/api/radio` (Deezer Artist Radio + Related Artists)
  if (vibe === 'all' || vibe === 'artist' || vibe === 'discover') {
    const collab = await fetchCollaborativeRadio(seedArtist, seedTitle, vibe, signal)
    if (signal?.aborted) return { tracks: [], reason: '' }
    if (collab && collab.tracks.length > 0) {
      const picked = filterAndDiversify(collab.tracks, vibe === 'artist' ? 8 : 2)
      if (picked.length >= 4) {
        return { tracks: picked, reason: collab.reason }
      }
    }
  }

  // 2. Fallback / Mood override ('chill', 'upbeat', or offline/local dev fallback)
  const cluster = findSeedCluster(seedArtist, seedTitle, seed.genre)
  const neighborArtists = cluster
    ? cluster.neighbors.filter(a => normArtist(a) !== seedArtistKey)
    : []

  let queries: string[] = []
  let reason = ''

  if (vibe === 'artist') {
    queries = [seedArtist, ...shuffleArr(neighborArtists).slice(0, 2)]
    reason = `More from ${seedArtist}`
  } else if (vibe === 'chill') {
    const pool = neighborArtists.length ? [...neighborArtists.slice(0, 3), ...CHILL_FALLBACK] : CHILL_FALLBACK
    queries = [`${seedArtist} acoustic`, ...shuffleArr(pool).slice(0, 4)]
    reason = `Chill · ${cluster?.genre || seed.genre || seedArtist}`
  } else if (vibe === 'upbeat') {
    const pool = neighborArtists.length ? [...neighborArtists.slice(0, 3), ...UPBEAT_FALLBACK] : UPBEAT_FALLBACK
    queries = shuffleArr(pool).slice(0, 4)
    reason = `Upbeat · ${cluster?.genre || seed.genre || seedArtist}`
  } else if (vibe === 'discover') {
    queries = neighborArtists.length
      ? shuffleArr(neighborArtists).slice(0, 5)
      : [seed.genre || seedArtist, `${seed.genre || 'indie'} underground`]
    reason = `Discover · ${cluster?.genre || seed.genre || seedArtist}`
  } else {
    queries = cluster
      ? [seedArtist, ...shuffleArr(neighborArtists).slice(0, 4)]
      : seed.genre
        ? [seedArtist, seed.genre]
        : [seedArtist]
    reason = cluster
      ? `Radio · ${seedArtist} · ${cluster.genre}`
      : `Radio · ${seedArtist}`
  }

  const uniqueQueries = [...new Set(queries.map(q => q.trim()).filter(Boolean))].slice(0, 5)
  const batches = await Promise.all(uniqueQueries.map(q => safeSearch(q, signal)))
  if (signal?.aborted) return { tracks: [], reason }

  const interleaved: Track[] = []
  const maxLen = Math.max(0, ...batches.map(b => b.length))
  for (let i = 0; i < Math.min(maxLen, 10); i++) {
    for (const batch of batches) {
      if (batch[i]) interleaved.push(batch[i])
    }
  }

  return {
    tracks: filterAndDiversify(interleaved, vibe === 'artist' ? 8 : 2),
    reason,
  }
}
