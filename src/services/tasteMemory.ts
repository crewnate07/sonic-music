import type { Track } from '../types'
import { extractArtistAndTitle, findSeedCluster, normArtist, normTitle } from './tasteEngine'
import { getSyncedYouTubeTasteTracks } from '../state/AuthContext'

export type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'night'

interface TrackMemory {
  track: Track
  plays: number
  completes: number
  skips: number
  score: number
  slots: Partial<Record<TimeSlot, number>>
  lastPlayedAt: number
}

interface ArtistMemory {
  name: string
  score: number
  recentSkips: number
  cooldownUntil: number
  slots: Partial<Record<TimeSlot, number>>
  lastInteractedAt: number
}

interface TasteMemoryStore {
  tracks: Record<string, TrackMemory>
  artists: Record<string, ArtistMemory>
}

const MEMORY_KEY = 'sonic:taste-memory:v1'
const LIBRARY_LIKED_KEY = 'sonic:liked:v1'
const YT_CACHE_KEY = 'sonic:yt-library:v1'
const COOLDOWN_MS = 24 * 60 * 60 * 1000 // 24 hours
const HALF_LIFE_DAYS = 21
const MAX_TRACKS = 150
const MAX_ARTISTS = 120

export function getCurrentTimeSlot(date = new Date()): TimeSlot {
  const h = date.getHours()
  if (h >= 5 && h < 12) return 'morning'
  if (h >= 12 && h < 18) return 'afternoon'
  if (h >= 18 && h < 22) return 'evening'
  return 'night'
}

export function getTimeSlotLabel(slot = getCurrentTimeSlot()): string {
  switch (slot) {
    case 'morning': return 'Morning'
    case 'afternoon': return 'Afternoon'
    case 'evening': return 'Evening'
    case 'night': return 'Late Night'
  }
}

function decayFactor(timestamp: number): number {
  if (!timestamp) return 0.5
  const ageDays = Math.max(0, (Date.now() - timestamp) / (1000 * 60 * 60 * 24))
  return Math.pow(0.5, ageDays / HALF_LIFE_DAYS)
}

function readMemory(): TasteMemoryStore {
  try {
    const raw = localStorage.getItem(MEMORY_KEY)
    if (!raw) return { tracks: {}, artists: {} }
    const parsed = JSON.parse(raw) as Partial<TasteMemoryStore>
    return {
      tracks: parsed.tracks && typeof parsed.tracks === 'object' ? parsed.tracks : {},
      artists: parsed.artists && typeof parsed.artists === 'object' ? parsed.artists : {},
    }
  } catch {
    return { tracks: {}, artists: {} }
  }
}

function writeMemory(store: TasteMemoryStore): void {
  try {
    const trackEntries = Object.entries(store.tracks)
    if (trackEntries.length > MAX_TRACKS) {
      trackEntries.sort((a, b) => b[1].lastPlayedAt - a[1].lastPlayedAt)
      store.tracks = Object.fromEntries(trackEntries.slice(0, MAX_TRACKS))
    }
    const artistEntries = Object.entries(store.artists)
    if (artistEntries.length > MAX_ARTISTS) {
      artistEntries.sort((a, b) => b[1].lastInteractedAt - a[1].lastInteractedAt)
      store.artists = Object.fromEntries(artistEntries.slice(0, MAX_ARTISTS))
    }
    localStorage.setItem(MEMORY_KEY, JSON.stringify(store))
  } catch {
    /* ignore storage quota */
  }
}

function isTrackPersistable(t: Track | null | undefined): t is Track {
  return Boolean(t && t.id && t.title && t.artist && !t.src.startsWith('blob:'))
}

function ensureArtist(store: TasteMemoryStore, artistName: string): { key: string; entry: ArtistMemory } | null {
  const clean = extractArtistAndTitle({ id: '', title: '', artist: artistName, duration: 0, hue: 0, version: 'original', src: '' }).artist
  const key = normArtist(clean)
  if (!key) return null
  if (!store.artists[key]) {
    store.artists[key] = {
      name: clean,
      score: 0,
      recentSkips: 0,
      cooldownUntil: 0,
      slots: {},
      lastInteractedAt: Date.now(),
    }
  }
  return { key, entry: store.artists[key] }
}

/** Called once a track has been genuinely listened to >= 20 seconds. */
export function recordTrackHeard(track: Track): void {
  if (!isTrackPersistable(track)) return
  const store = readMemory()
  const slot = getCurrentTimeSlot()
  const now = Date.now()

  const prev = store.tracks[track.id]
  const plays = (prev?.plays ?? 0) + 1
  const repeatBonus = plays >= 2 ? 3 : 0
  const decayedPrev = prev ? prev.score * decayFactor(prev.lastPlayedAt) : 0

  store.tracks[track.id] = {
    track,
    plays,
    completes: prev?.completes ?? 0,
    skips: prev?.skips ?? 0,
    score: Math.min(40, decayedPrev + 1 + repeatBonus),
    slots: { ...(prev?.slots ?? {}), [slot]: (prev?.slots?.[slot] ?? 0) + 1 },
    lastPlayedAt: now,
  }

  const a = ensureArtist(store, track.artist)
  if (a) {
    const decayedA = a.entry.score * decayFactor(a.entry.lastInteractedAt)
    a.entry.score = Math.min(60, decayedA + 1 + (plays >= 2 ? 2 : 0))
    a.entry.recentSkips = 0
    a.entry.cooldownUntil = 0
    a.entry.slots[slot] = (a.entry.slots[slot] ?? 0) + 1
    a.entry.lastInteractedAt = now
  }

  writeMemory(store)
}

/** Called once a track reaches >= 80% completion or finishes playing naturally. */
export function recordTrackCompleted(track: Track): void {
  if (!isTrackPersistable(track)) return
  const store = readMemory()
  const slot = getCurrentTimeSlot()
  const now = Date.now()

  const prev = store.tracks[track.id]
  const decayedPrev = prev ? prev.score * decayFactor(prev.lastPlayedAt) : 0

  store.tracks[track.id] = {
    track,
    plays: Math.max(1, prev?.plays ?? 0),
    completes: (prev?.completes ?? 0) + 1,
    skips: prev?.skips ?? 0,
    score: Math.min(45, decayedPrev + 3),
    slots: { ...(prev?.slots ?? {}), [slot]: (prev?.slots?.[slot] ?? 0) + 1 },
    lastPlayedAt: now,
  }

  const a = ensureArtist(store, track.artist)
  if (a) {
    const decayedA = a.entry.score * decayFactor(a.entry.lastInteractedAt)
    a.entry.score = Math.min(65, decayedA + 2.5)
    a.entry.recentSkips = 0
    a.entry.cooldownUntil = 0
    a.entry.slots[slot] = (a.entry.slots[slot] ?? 0) + 1
    a.entry.lastInteractedAt = now
  }

  writeMemory(store)
}

/** Called on manual skip under 15s: penalizes track & artist; 2 consecutive artist skips trigger 24h cooldown. */
export function recordTrackFastSkip(track: Track): void {
  if (!isTrackPersistable(track)) return
  const store = readMemory()
  const now = Date.now()

  const prev = store.tracks[track.id]
  const decayedPrev = prev ? prev.score * decayFactor(prev.lastPlayedAt) : 0
  store.tracks[track.id] = {
    track,
    plays: prev?.plays ?? 0,
    completes: prev?.completes ?? 0,
    skips: (prev?.skips ?? 0) + 1,
    score: Math.max(-20, decayedPrev - 3),
    slots: prev?.slots ?? {},
    lastPlayedAt: now,
  }

  const a = ensureArtist(store, track.artist)
  if (a) {
    const decayedA = a.entry.score * decayFactor(a.entry.lastInteractedAt)
    a.entry.score = Math.max(-25, decayedA - 2)
    a.entry.recentSkips = (a.entry.recentSkips || 0) + 1
    if (a.entry.recentSkips >= 2) {
      a.entry.cooldownUntil = now + COOLDOWN_MS
    }
    a.entry.lastInteractedAt = now
  }

  writeMemory(store)
}

/** Boosts track & artist in Taste Memory when user likes a song. */
export function recordTrackLikeSignal(track: Track, liked: boolean): void {
  if (!isTrackPersistable(track)) return
  const store = readMemory()
  const now = Date.now()
  const delta = liked ? 5 : -3

  const prev = store.tracks[track.id]
  const decayedPrev = prev ? prev.score * decayFactor(prev.lastPlayedAt) : 0
  store.tracks[track.id] = {
    track,
    plays: Math.max(prev?.plays ?? 0, liked ? 1 : 0),
    completes: prev?.completes ?? 0,
    skips: prev?.skips ?? 0,
    score: Math.max(-10, Math.min(50, decayedPrev + delta)),
    slots: prev?.slots ?? {},
    lastPlayedAt: now,
  }

  const a = ensureArtist(store, track.artist)
  if (a) {
    const decayedA = a.entry.score * decayFactor(a.entry.lastInteractedAt)
    a.entry.score = Math.max(-15, Math.min(70, decayedA + (liked ? 4 : -2)))
    if (liked) {
      a.entry.recentSkips = 0
      a.entry.cooldownUntil = 0
    }
    a.entry.lastInteractedAt = now
  }

  writeMemory(store)
}

export function isArtistOnCooldown(artist: string): boolean {
  const key = normArtist(artist)
  if (!key) return false
  const entry = readMemory().artists[key]
  return Boolean(entry && entry.cooldownUntil > Date.now())
}

export function getCooldownArtists(): string[] {
  const store = readMemory()
  const now = Date.now()
  return Object.values(store.artists)
    .filter(a => a.cooldownUntil > now)
    .map(a => a.name)
}

export function getEffectiveArtistScore(artist: string, slot = getCurrentTimeSlot()): number {
  const key = normArtist(artist)
  if (!key) return 0
  const entry = readMemory().artists[key]
  if (!entry) return 0
  if (entry.cooldownUntil > Date.now()) return -100
  const base = entry.score * decayFactor(entry.lastInteractedAt)
  const slotHits = entry.slots?.[slot] ?? 0
  return base + Math.min(4, slotHits * 0.8)
}

/** Returns user's top artists weighted for the current time of day (morning/afternoon/evening/night). */
export function getTimeSlotTopArtists(limit = 6): string[] {
  const store = readMemory()
  const slot = getCurrentTimeSlot()
  const now = Date.now()
  return Object.values(store.artists)
    .filter(a => a.cooldownUntil <= now && a.score > 0.5)
    .map(a => ({
      name: a.name,
      rank: a.score * decayFactor(a.lastInteractedAt) + (a.slots?.[slot] ?? 0) * 1.8,
    }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit)
    .map(x => x.name)
}

function readAllLikedTracks(): Track[] {
  const out: Track[] = []
  try {
    const rawLib = localStorage.getItem(LIBRARY_LIKED_KEY)
    if (rawLib) {
      const parsed = JSON.parse(rawLib) as Track[]
      if (Array.isArray(parsed)) out.push(...parsed)
    }
  } catch {
    /* ignore */
  }
  try {
    const rawYt = localStorage.getItem(YT_CACHE_KEY)
    if (rawYt) {
      const parsed = JSON.parse(rawYt) as { likedTracks?: Track[] }
      if (Array.isArray(parsed?.likedTracks)) out.push(...parsed.likedTracks)
    }
  } catch {
    /* ignore */
  }
  return out
}

/**
 * Smart 75/25 On-Repeat Injection (Strict Same-Ecosystem Filter):
 * Selects up to `limit` (default 3) of the user's genuinely repeated / liked tracks
 * ONLY if their artist belongs to the exact sonic ecosystem of `seed` (seed artist,
 * community playlist co-occurrence artists, or seed micro-genre cluster).
 * Automatically disabled in `discover` mode.
 */
export function pickSameEcosystemOnRepeat(opts: {
  seed: Track
  poolTracks: readonly Track[]
  excludeIds: Set<string>
  excludeTitles: Set<string>
  vibe: string
  limit?: number
}): Track[] {
  if (opts.vibe === 'discover') return []
  const limit = opts.limit ?? 3
  const store = readMemory()
  const slot = getCurrentTimeSlot()
  const now = Date.now()

  const { artist: seedArtist, title: seedTitle } = extractArtistAndTitle(opts.seed)
  const seedArtistKey = normArtist(seedArtist)
  const seedTitleKey = normTitle(seedTitle)

  // Build strict Same-Ecosystem Artist Allowlist from seed + real Community/Radio pool + cluster
  const ecosystemArtists = new Set<string>()
  if (seedArtistKey) ecosystemArtists.add(seedArtistKey)
  for (const t of opts.poolTracks) {
    const k = normArtist(extractArtistAndTitle(t).artist)
    if (k) ecosystemArtists.add(k)
  }
  const cluster = findSeedCluster(seedArtist, seedTitle, opts.seed.genre)
  if (cluster) {
    for (const n of cluster.neighbors) {
      const k = normArtist(n)
      if (k) ecosystemArtists.add(k)
    }
  }

  // Candidate pool: repeated tracks in TasteMemory (plays >= 2 or completes >= 1) + liked / YouTube liked
  const candidateMap = new Map<string, { track: Track; rank: number }>()

  for (const mem of Object.values(store.tracks)) {
    if (mem.plays < 2 && mem.completes < 1) continue
    if (mem.score <= 0) continue
    const t = mem.track
    if (!t || (!t.youtubeId && (t.duration < 25 || t.duration > 720))) continue
    const decayed = mem.score * decayFactor(mem.lastPlayedAt)
    const slotBonus = (mem.slots?.[slot] ?? 0) * 1.4
    candidateMap.set(t.id, { track: t, rank: decayed + mem.plays * 1.5 + slotBonus })
  }

  for (const t of readAllLikedTracks()) {
    if (!t?.id || (!t.youtubeId && (t.duration < 25 || t.duration > 720))) continue
    const prev = candidateMap.get(t.id)
    if (prev) {
      prev.rank += 4
    } else {
      candidateMap.set(t.id, { track: t, rank: 4.5 })
    }
  }

  // Also lightly check synced YouTube liked titles (already inside readAllLikedTracks)
  void getSyncedYouTubeTasteTracks

  const picked: Track[] = []
  const usedArtists = new Set<string>()
  const ranked = [...candidateMap.values()].sort((a, b) => b.rank - a.rank)

  for (const { track } of ranked) {
    if (picked.length >= limit) break
    if (opts.excludeIds.has(track.id)) continue
    const tKey = normTitle(track.title)
    if (!tKey || opts.excludeTitles.has(tKey)) continue
    if (seedTitleKey.length >= 4 && (tKey.includes(seedTitleKey) || seedTitleKey.includes(tKey))) continue

    const aKey = normArtist(extractArtistAndTitle(track).artist)
    if (!aKey || !ecosystemArtists.has(aKey)) continue
    if (usedArtists.has(aKey)) continue

    const aMem = store.artists[aKey]
    if (aMem && aMem.cooldownUntil > now) continue

    usedArtists.add(aKey)
    picked.push({
      ...track,
      sourceLabel: 'On Repeat',
    })
  }

  return picked
}

export interface TasteMemorySnapshot {
  tracks: Record<string, TrackMemory>
  artists: Record<string, ArtistMemory>
}

/** Exports compact top Taste Memory entries for encrypted cross-device cloud sync. */
export function exportTasteMemorySnapshot(): TasteMemorySnapshot {
  const store = readMemory()
  const topTracks = Object.entries(store.tracks)
    .sort((a, b) => b[1].lastPlayedAt - a[1].lastPlayedAt)
    .slice(0, 45)
  const topArtists = Object.entries(store.artists)
    .sort((a, b) => b[1].lastInteractedAt - a[1].lastInteractedAt)
    .slice(0, 50)
  return {
    tracks: Object.fromEntries(topTracks),
    artists: Object.fromEntries(topArtists),
  }
}

/** Merges remote cloud Taste Memory cleanly into local Taste Memory without losing local plays. */
export function mergeTasteMemorySnapshot(remote?: TasteMemorySnapshot | null): void {
  if (!remote || typeof remote !== 'object') return
  const local = readMemory()

  if (remote.tracks && typeof remote.tracks === 'object') {
    for (const [id, rMem] of Object.entries(remote.tracks)) {
      if (!rMem || !isTrackPersistable(rMem.track)) continue
      const lMem = local.tracks[id]
      if (!lMem) {
        local.tracks[id] = rMem
      } else {
        local.tracks[id] = {
          track: rMem.lastPlayedAt > lMem.lastPlayedAt ? rMem.track : lMem.track,
          plays: Math.max(lMem.plays, rMem.plays),
          completes: Math.max(lMem.completes, rMem.completes),
          skips: Math.max(lMem.skips, rMem.skips),
          score: rMem.lastPlayedAt > lMem.lastPlayedAt ? rMem.score : lMem.score,
          slots: { ...lMem.slots, ...rMem.slots },
          lastPlayedAt: Math.max(lMem.lastPlayedAt, rMem.lastPlayedAt),
        }
      }
    }
  }

  if (remote.artists && typeof remote.artists === 'object') {
    for (const [key, rArt] of Object.entries(remote.artists)) {
      if (!rArt || !rArt.name) continue
      const lArt = local.artists[key]
      if (!lArt) {
        local.artists[key] = rArt
      } else {
        local.artists[key] = {
          name: lArt.name || rArt.name,
          score: rArt.lastInteractedAt > lArt.lastInteractedAt ? rArt.score : lArt.score,
          recentSkips: rArt.lastInteractedAt > lArt.lastInteractedAt ? rArt.recentSkips : lArt.recentSkips,
          cooldownUntil: Math.max(lArt.cooldownUntil, rArt.cooldownUntil),
          slots: { ...lArt.slots, ...rArt.slots },
          lastInteractedAt: Math.max(lArt.lastInteractedAt, rArt.lastInteractedAt),
        }
      }
    }
  }

  writeMemory(local)
}

/**
 * Re-ranks bridge candidates using the user's personal Taste Memory:
 * - Drops artists currently in 24h skip cooldown
 * - Keeps high-signal Community / Sonic Vibe tracks near the front while lifting
 *   artists with positive Taste Memory + current Time-of-Day affinity.
 */
export function rerankByTasteMemory(candidates: readonly Track[]): Track[] {
  const store = readMemory()
  const slot = getCurrentTimeSlot()
  const now = Date.now()

  return candidates
    .filter(t => {
      const aKey = normArtist(extractArtistAndTitle(t).artist)
      const aMem = aKey ? store.artists[aKey] : undefined
      if (aMem && aMem.cooldownUntil > now) return false
      const tMem = store.tracks[t.id]
      if (tMem && tMem.skips >= 2 && tMem.plays === 0) return false
      return true
    })
    .map((track, idx) => {
      const aKey = normArtist(extractArtistAndTitle(track).artist)
      const aScore = aKey ? getEffectiveArtistScore(aKey, slot) : 0
      const tMem = store.tracks[track.id]
      const tPenalty = tMem && tMem.score < 0 ? tMem.score : 0
      // Preserve strong base ordering (Community Mix / YT / Sonic Vibe), apply personal nudge (-6..+6)
      const personalNudge = Math.max(-6, Math.min(6, aScore * 0.25 + tPenalty * 0.5))
      return { track, sortKey: idx - personalNudge }
    })
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(x => x.track)
}
