import { provider } from './itunesProvider'
import {
  diversifyTracks,
  extractArtistAndTitle,
  findSeedCluster,
  normArtist,
  normTitle,
  shuffleArr,
} from './tasteEngine'
import { fetchYouTubeVideoTags } from './youtubeEngine'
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
 * Zero-Mood-Swing, Niche-Genre-Aware Infinite Radio Engine:
 * 1) Reads the playing track's real YouTube micro-genre tags (1 quota unit, cached forever!).
 * 2) Locks strictly to the CURRENT track's artist, micro-genre tags & sonic cluster so older
 *    unrelated history (e.g. R&B from earlier) NEVER hijacks Stress Relief, Daft Punk, or
 *    underground tracks like "ICE - u werent really here"!
 */
export async function fetchRadioTracks(
  seed: Track,
  vibe: RadioVibe,
  excludeTracks: readonly Track[],
  activeYouTubeId?: string,
  signal?: AbortSignal,
): Promise<RadioResult> {
  const { artist: seedArtist, title: seedTitle } = extractArtistAndTitle(seed)
  const seedTitleCore = normTitle(seedTitle)
  const seedArtistKey = normArtist(seedArtist)

  // 1. Fetch real YouTube micro-genre tags (1 API unit, cached locally!) for niche/underground accuracy
  const ytId = activeYouTubeId || seed.youtubeId
  const ytTags = ytId ? await fetchYouTubeVideoTags(ytId, signal) : []
  if (signal?.aborted) return { tracks: [], reason: '' }

  // 2. Match strictly against the CURRENT seed track + its real YouTube tags (ZERO stale mood-swing!)
  const cluster = findSeedCluster(seedArtist, seedTitle, seed.genre, ytTags)
  const neighborArtists = cluster
    ? cluster.neighbors.filter(a => normArtist(a) !== seedArtistKey)
    : []

  // Clean micro-genre tags that don't just repeat the exact song title
  const usableTags = ytTags.filter(tag => {
    const t = normTitle(tag)
    return t.length >= 3 && (!seedTitleCore || !t.includes(seedTitleCore))
  })

  let queries: string[] = []
  let reason = ''

  if (vibe === 'artist') {
    queries = [seedArtist, ...shuffleArr(neighborArtists).slice(0, 2)]
    reason = `More from ${seedArtist}`
  } else if (vibe === 'chill') {
    const pool = neighborArtists.length ? [...neighborArtists.slice(0, 3), ...CHILL_FALLBACK] : CHILL_FALLBACK
    queries = [`${seedArtist} ambient chill`, ...shuffleArr(pool).slice(0, 4)]
    reason = `Chill · ${cluster?.genre || seed.genre || seedArtist}`
  } else if (vibe === 'upbeat') {
    const pool = neighborArtists.length ? [...neighborArtists.slice(0, 3), ...UPBEAT_FALLBACK] : UPBEAT_FALLBACK
    queries = shuffleArr(pool).slice(0, 4)
    reason = `Upbeat · ${cluster?.genre || seed.genre || seedArtist}`
  } else if (vibe === 'discover') {
    if (usableTags.length > 0) {
      queries = [...shuffleArr(usableTags).slice(0, 3), ...shuffleArr(neighborArtists).slice(0, 2)]
      reason = `Discover · ${usableTags[0]}`
    } else if (neighborArtists.length > 0) {
      queries = shuffleArr(neighborArtists).slice(0, 5)
      reason = `Discover · ${cluster!.genre}`
    } else if (seed.genre) {
      queries = [seed.genre, `${seed.genre} underground`, `${seed.genre} indie`]
      reason = `Discover · ${seed.genre}`
    } else {
      queries = [`${seedArtist} similar`, `${seedTitle} ambient`]
      reason = `Discover · ${seedArtist}`
    }
  } else {
    // 'all': strictly locked to the current song's exact micro-genre & artist!
    if (cluster) {
      queries = [seedArtist, ...shuffleArr(neighborArtists).slice(0, 4), ...usableTags.slice(0, 1)]
      reason = `Locked to ${seedArtist} · ${cluster.genre}`
    } else if (usableTags.length > 0) {
      // Niche / underground track (e.g. "ICE u werent really here") -> driven by real YouTube tags!
      queries = [seedArtist, ...shuffleArr(usableTags).slice(0, 4)]
      reason = `Tuned to ${usableTags.slice(0, 2).join(' · ')}`
    } else if (seed.genre) {
      queries = [seedArtist, seed.genre, `${seed.genre} instrumental`]
      reason = `Locked to ${seedArtist} · ${seed.genre}`
    } else {
      queries = [seedArtist, `${seedTitle} type`, `${seedArtist} music`]
      reason = `Radio · ${seedArtist}`
    }
  }

  // Deduplicate query strings
  const uniqueQueries = [...new Set(queries.map(q => q.trim()).filter(Boolean))].slice(0, 5)
  const batches = await Promise.all(uniqueQueries.map(q => safeSearch(q, signal)))
  if (signal?.aborted) return { tracks: [], reason }

  // Interleave batches for rich multi-artist diversity
  const interleaved: Track[] = []
  const maxLen = Math.max(0, ...batches.map(b => b.length))
  for (let i = 0; i < Math.min(maxLen, 10); i++) {
    for (const batch of batches) {
      if (batch[i]) interleaved.push(batch[i])
    }
  }

  const excludeIds = new Set(excludeTracks.map(t => t.id))
  excludeIds.add(seed.id)
  const excludeTitles = new Set(excludeTracks.map(t => normTitle(t.title)).filter(Boolean))
  if (seedTitleCore) excludeTitles.add(seedTitleCore)

  const filtered = interleaved.filter(t => {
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

  const diversified = diversifyTracks(shuffleArr(filtered), {
    maxPerArtist: vibe === 'artist' ? 8 : 2,
    limit: 14,
    excludeIds,
    excludeTitles,
  })

  return { tracks: diversified, reason }
}
