import type { Track } from '../types'
import { normArtist, normTitle } from './tasteEngine'
import { getSyncedYouTubeTasteArtists, getSyncedYouTubeTasteTracks } from '../state/AuthContext'

export interface TrackRef {
  title: string
  artist: string
}

export interface BridgeResult {
  tracks: Track[]
  reason: string
  provider: string
  aiUsed?: boolean
}

interface CacheEntry {
  ts: number
  data: BridgeResult
}

const CACHE_KEY = 'sonic:bridge:v3'
const CACHE_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours
const MAX_CACHE_ENTRIES = 30

function readCache(): Record<string, CacheEntry> {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, CacheEntry>) : {}
  } catch {
    return {}
  }
}

function writeCache(cache: Record<string, CacheEntry>): void {
  try {
    const now = Date.now()
    const fresh = Object.entries(cache)
      .filter(([, v]) => now - v.ts < CACHE_TTL_MS)
      .sort((a, b) => b[1].ts - a[1].ts)
      .slice(0, MAX_CACHE_ENTRIES)
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(fresh)))
  } catch {
    /* ignore storage quota */
  }
}

export interface BridgeParams {
  title: string
  artist: string
  durationSec?: number
  youtubeId?: string
  vibe: string
  excludeKeys?: string[]
  skippedTracks?: TrackRef[]
  /** 3-5 most recent tracks genuinely listened to (>= 15s), excluding fast skips. */
  recentHistory?: TrackRef[]
  signal?: AbortSignal
}

/**
 * Client for `/api/yt-bridge` with 12-hour localStorage cache and AbortSignal.
 * Bypasses local cache whenever `skippedTracks` has signals so Vibe Rescue can course-correct immediately.
 */
export async function fetchQueueBridge(params: BridgeParams): Promise<BridgeResult | null> {
  const skippedList = params.skippedTracks ?? []
  const recentList = (params.recentHistory ?? []).slice(-5)
  const userTasteArtists = getSyncedYouTubeTasteArtists()
  const userTasteTracks = getSyncedYouTubeTasteTracks()
  const hasSkipSignals = skippedList.length > 0
  const hasPersonalTaste = userTasteArtists.length > 0 || userTasteTracks.length > 0

  const cacheKey = `${normArtist(params.artist)}|${normTitle(params.title)}|${params.vibe}${hasPersonalTaste ? '|yt' : ''}`
  const skippedArtistSet = new Set(skippedList.map(s => normArtist(s.artist)).filter(Boolean))
  const excludeSet = new Set((params.excludeKeys ?? []).map(normTitle).filter(Boolean))

  // 1. Check 12-hour localStorage cache (BYPASS whenever skippedTracks exist so Vibe Rescue runs fresh!)
  const cache = readCache()
  if (!hasSkipSignals) {
    const hit = cache[cacheKey]
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS && hit.data.tracks.length > 0) {
      const filtered = hit.data.tracks.filter(
        t => !skippedArtistSet.has(normArtist(t.artist)) && !excludeSet.has(normTitle(t.title)),
      )
      if (filtered.length >= 4) {
        return { ...hit.data, tracks: filtered }
      }
    }
  }

  // 2. Query Vercel Serverless `/api/yt-bridge` via POST JSON (preserves rich recentHistory, skippedTracks & YouTube taste)
  try {
    const body = {
      title: params.title,
      artist: params.artist,
      durationSec: params.durationSec && params.durationSec > 0 ? Math.round(params.durationSec) : undefined,
      youtubeId: params.youtubeId || undefined,
      vibe: params.vibe,
      excludeKeys: (params.excludeKeys ?? []).slice(0, 25),
      skippedTracks: skippedList.slice(-8),
      recentHistory: recentList,
      userTasteArtists,
      userTasteTracks,
    }

    const res = await fetch('/api/yt-bridge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: params.signal,
    })
    if (!res.ok) return null
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) return null

    const data = (await res.json()) as Partial<BridgeResult>
    if (!data.tracks?.length) return null

    const result: BridgeResult = {
      tracks: data.tracks,
      reason: data.reason || `Bridge · ${params.artist}`,
      provider: data.provider || 'bridge',
      aiUsed: Boolean(data.aiUsed),
    }

    // Only cache non-rescue baseline results so session corrections stay fresh
    if (!hasSkipSignals) {
      cache[cacheKey] = { ts: Date.now(), data: result }
      writeCache(cache)
    }
    return result
  } catch {
    return null
  }
}
