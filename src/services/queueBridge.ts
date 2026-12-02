import type { Track } from '../types'
import { normArtist, normTitle } from './tasteEngine'

export interface BridgeResult {
  tracks: Track[]
  reason: string
  provider: string
}

interface CacheEntry {
  ts: number
  data: BridgeResult
}

const CACHE_KEY = 'sonic:bridge:v1'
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
  skippedTracks?: string[]
  signal?: AbortSignal
}

/**
 * Client for `/api/yt-bridge` with 12-hour localStorage cache and AbortSignal.
 * Returns metadata-only tracks; YouTube IDs are resolved lazily 1 track at a time in PlayerContext.
 */
export async function fetchQueueBridge(params: BridgeParams): Promise<BridgeResult | null> {
  const cacheKey = `${normArtist(params.artist)}|${normTitle(params.title)}|${params.vibe}`
  const skippedSet = new Set((params.skippedTracks ?? []).map(normArtist).filter(Boolean))
  const excludeSet = new Set((params.excludeKeys ?? []).map(normTitle).filter(Boolean))

  // 1. Check 12-hour localStorage cache first
  const cache = readCache()
  const hit = cache[cacheKey]
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS && hit.data.tracks.length > 0) {
    const filtered = hit.data.tracks.filter(
      t => !skippedSet.has(normArtist(t.artist)) && !excludeSet.has(normTitle(t.title)),
    )
    if (filtered.length >= 4) {
      return { ...hit.data, tracks: filtered }
    }
  }

  // 2. Query Vercel Serverless `/api/yt-bridge`
  try {
    const qs = new URLSearchParams({
      artist: params.artist,
      title: params.title,
      vibe: params.vibe,
    })
    if (params.durationSec && params.durationSec > 0) qs.set('durationSec', String(Math.round(params.durationSec)))
    if (params.youtubeId) qs.set('youtubeId', params.youtubeId)
    if (params.excludeKeys?.length) qs.set('excludeKeys', params.excludeKeys.slice(0, 20).join(','))
    if (params.skippedTracks?.length) qs.set('skippedTracks', params.skippedTracks.slice(-8).join(','))

    const res = await fetch(`/api/yt-bridge?${qs.toString()}`, { signal: params.signal })
    if (!res.ok) return null
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) return null

    const data = (await res.json()) as Partial<BridgeResult>
    if (!data.tracks?.length) return null

    const result: BridgeResult = {
      tracks: data.tracks,
      reason: data.reason || `Bridge · ${params.artist}`,
      provider: data.provider || 'bridge',
    }

    cache[cacheKey] = { ts: Date.now(), data: result }
    writeCache(cache)
    return result
  } catch {
    return null
  }
}
