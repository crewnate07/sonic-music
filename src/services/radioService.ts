import { provider } from './itunesProvider'
import {
  buildTasteProfile,
  diversifyTracks,
  extractArtistAndTitle,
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

const CHILL_QUERIES = ['Cigarettes After Sex', 'Mazzy Star', 'Slowdive', 'Men I Trust', 'Faye Webster', 'Jeff Buckley']
const UPBEAT_QUERIES = ['The Weeknd', 'Daft Punk', 'Arctic Monkeys', 'The Strokes', 'Tame Impala', 'Fred again..']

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
 * Generates session-aware YouTube-Music-style upcoming tracks using:
 * 1) the current seed track,
 * 2) recent listening history (latest session plays!), and
 * 3) liked songs — so playing "Creep" then "Let Down" tunes Up Next into Alternative Rock / related artists!
 */
export async function fetchRadioTracks(
  seed: Track,
  vibe: RadioVibe,
  excludeTracks: readonly Track[],
  recentHistory: readonly Track[] = [],
  likedTracks: readonly Track[] = [],
  signal?: AbortSignal,
): Promise<RadioResult> {
  const { artist: seedArtist, title: seedTitle } = extractArtistAndTitle(seed)
  const seedTitleCore = normTitle(seedTitle)
  const seedArtistKey = normArtist(seedArtist)

  // Seed track gets top priority in the session taste profile alongside recent plays + likes
  const profile = buildTasteProfile([seed, ...recentHistory.slice(0, 8)], likedTracks)
  const neighborArtists = profile.relatedArtists.filter(a => normArtist(a) !== seedArtistKey)

  let queries: string[] = []
  let reason = ''

  if (vibe === 'artist') {
    queries = [seedArtist, ...shuffleArr(neighborArtists).slice(0, 2)]
    reason = `More from ${seedArtist}`
  } else if (vibe === 'discover') {
    queries = shuffleArr(neighborArtists).slice(0, 5)
    reason = profile.topGenres[0] ? `Discover · ${profile.topGenres[0]}` : `Similar to ${seedArtist}`
  } else if (vibe === 'chill') {
    const chillMix = shuffleArr([...neighborArtists.slice(0, 3), ...CHILL_QUERIES]).slice(0, 4)
    queries = [`${seedArtist} acoustic`, ...chillMix]
    reason = `Chill mix · ${profile.topGenres[0] || seedArtist}`
  } else if (vibe === 'upbeat') {
    const upbeatMix = shuffleArr([...neighborArtists.slice(0, 3), ...UPBEAT_QUERIES]).slice(0, 4)
    queries = upbeatMix
    reason = `Upbeat mix · ${profile.topGenres[0] || seedArtist}`
  } else {
    // 'all': true session-aware YouTube Music Radio — blends seed artist + 4 sonic neighbors from session history!
    queries = [seedArtist, ...shuffleArr(neighborArtists).slice(0, 4)]
    reason = profile.topGenres[0]
      ? `Tuned to ${seedArtist} · ${profile.topGenres[0]}`
      : `Radio · ${seedArtist}`
  }

  const batches = await Promise.all(queries.map(q => safeSearch(q, signal)))
  if (signal?.aborted) return { tracks: [], reason }

  // Interleave batches so every related artist gets mixed cleanly
  const interleaved: Track[] = []
  const maxLen = Math.max(0, ...batches.map(b => b.length))
  for (let i = 0; i < Math.min(maxLen, 10); i++) {
    for (const batch of batches) {
      if (batch[i]) interleaved.push(batch[i])
    }
  }

  // Strictly block any duplicate/cover/remix of the seed song title AND already-queued tracks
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
