import { provider } from './catalogProvider'
import { fetchQueueBridge, type TrackRef } from './queueBridge'
import { pickSameEcosystemOnRepeat, rerankByTasteMemory } from './tasteMemory'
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
 * Hybrid Cross-Platform Queue Bridge + Taste Fallback Engine:
 * 1) Primary: `/api/yt-bridge` via `queueBridge.ts` (12h localStorage cache, 1x MusicBrainz/ListenBrainz + fast Deezer Radio fallback)
 * 2) Fallback (local Vite dev without serverless): Curated cluster & genre matching via iTunes.
 */
export async function fetchRadioTracks(
  seed: Track,
  vibe: RadioVibe,
  excludeTracks: readonly Track[],
  skippedTracks: readonly TrackRef[] = [],
  recentHistory: readonly TrackRef[] = [],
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
    // Preserve high-signal order (Community Co-Occurrence + Sonic Vibe AI) while shuffling the deep radio tail
    const isHighSignal = (t: Track) =>
      t.source === 'ai' || t.sourceLabel === 'Community Mix' || t.sourceLabel === 'Community YT'
    const priorityTracks = clean.filter(isHighSignal)
    const regularTracks = clean.filter(t => !isHighSignal(t))
    const ordered = [...priorityTracks, ...shuffleArr(regularTracks)]
    const diversified = diversifyTracks(ordered, {
      maxPerArtist,
      limit: 16,
      excludeIds,
      excludeTitles,
    })
    const reranked = rerankByTasteMemory(diversified)

    // Smart 75/25 Familiar + Discovery Ratio: weave up to 3 Same-Ecosystem On-Repeat tracks at slots 2, 6, 10
    const onRepeat = pickSameEcosystemOnRepeat({
      seed,
      poolTracks: [...candidates, ...reranked],
      excludeIds: new Set([...excludeIds, ...reranked.map(t => t.id)]),
      excludeTitles: new Set([...excludeTitles, ...reranked.map(t => normTitle(t.title)).filter(Boolean)]),
      vibe,
      limit: 3,
    })
    if (onRepeat.length === 0) return reranked

    const merged = [...reranked]
    const slots = [2, 6, 10]
    onRepeat.forEach((track, i) => {
      const targetIdx = Math.min(slots[i] ?? merged.length, merged.length)
      merged.splice(targetIdx, 0, track)
    })
    return merged.slice(0, 18)
  }

  // 1. Primary: Cross-Platform Queue Bridge (`/api/yt-bridge`) with invisible AI curator + 12h cache
  const bridge = await fetchQueueBridge({
    artist: seedArtist,
    title: seedTitle,
    durationSec: seed.duration,
    youtubeId: seed.youtubeId,
    vibe,
    excludeKeys: [...excludeTitles],
    skippedTracks: [...skippedTracks],
    recentHistory: [...recentHistory],
    signal,
  })
  if (signal?.aborted) return { tracks: [], reason: '' }
  if (bridge && bridge.tracks.length > 0) {
    const picked = filterAndDiversify(bridge.tracks, vibe === 'artist' ? 8 : 2)
    if (picked.length >= 3) {
      return { tracks: picked, reason: bridge.reason }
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
