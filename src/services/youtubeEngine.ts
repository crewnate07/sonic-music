import type { Track } from '../types'

const YT_KEY_STORAGE = 'sonic:yt-api-key'
const YT_CACHE_STORAGE = 'sonic:yt-match-cache:v2'
const YT_MODE_STORAGE = 'sonic:playback-mode'

export type PlaybackMode = 'auto' | 'preview'

export interface YTPlayerInstance {
  loadVideoById(videoId: string): void
  cueVideoById(videoId: string): void
  playVideo(): void
  pauseVideo(): void
  stopVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  setVolume(volume: number): void
  mute(): void
  unMute(): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  destroy(): void
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          height?: string | number
          width?: string | number
          videoId?: string
          playerVars?: Record<string, string | number>
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void
            onError?: (e: { data: number; target: YTPlayerInstance }) => void
          }
        },
      ) => YTPlayerInstance
      PlayerState: {
        UNSTARTED: -1
        ENDED: 0
        PLAYING: 1
        PAUSED: 2
        BUFFERING: 3
        CUED: 5
      }
    }
    onYouTubeIframeAPIReady?: () => void
  }
}

export function getYouTubeApiKey(): string {
  try {
    const saved = localStorage.getItem(YT_KEY_STORAGE)?.trim()
    if (saved) return saved
  } catch {
    /* ignore */
  }
  return (import.meta.env.VITE_YOUTUBE_API_KEY || '').trim()
}

export function saveYouTubeApiKey(key: string) {
  try {
    const clean = key.trim()
    if (clean) localStorage.setItem(YT_KEY_STORAGE, clean)
    else localStorage.removeItem(YT_KEY_STORAGE)
  } catch {
    /* ignore */
  }
}

export function getPlaybackMode(): PlaybackMode {
  try {
    return localStorage.getItem(YT_MODE_STORAGE) === 'preview' ? 'preview' : 'auto'
  } catch {
    return 'auto'
  }
}

export function savePlaybackMode(mode: PlaybackMode) {
  try {
    localStorage.setItem(YT_MODE_STORAGE, mode)
  } catch {
    /* ignore */
  }
}

type MatchCache = Record<string, string[]>

function readCache(): MatchCache {
  try {
    const raw = localStorage.getItem(YT_CACHE_STORAGE)
    return raw ? (JSON.parse(raw) as MatchCache) : {}
  } catch {
    return {}
  }
}

function writeCache(cache: MatchCache) {
  try {
    const entries = Object.entries(cache)
    // Keep cache bounded to 400 recent matched tracks
    const trimmed = entries.length > 400 ? Object.fromEntries(entries.slice(-400)) : cache
    localStorage.setItem(YT_CACHE_STORAGE, JSON.stringify(trimmed))
  } catch {
    /* ignore */
  }
}

export function getMatchCacheCount(): number {
  return Object.keys(readCache()).length
}

export function clearMatchCache() {
  try {
    localStorage.removeItem(YT_CACHE_STORAGE)
  } catch {
    /* ignore */
  }
}

const LONG_SPAM_RE = /\b(\d+\s*(hours?|hrs?|h\b)|full\s*album|live\s*stream|24\/7|sleep\s*music|study\s*mix|compilation|playlist|nonstop)\b/i

/**
 * Resolves a Sonic Track into up to 3 embeddable official YouTube audio/music video IDs.
 * Verifies real video durations (1-unit videos.list batch) to strictly reject livestreams
 * and 1-hour/60-hour ambient loops, ranking candidates closest to the track's true duration.
 */
export async function resolveYouTubeIds(track: Track, signal?: AbortSignal): Promise<string[]> {
  if (track.youtubeId) return [track.youtubeId]

  const cacheKey = `${track.id}`
  const cache = readCache()
  if (cache[cacheKey]?.length) return cache[cacheKey]

  // 1. Primary: Server-side rotating 3-key YouTube pool + Vercel Edge CDN (24h) + Redis (30d) cache
  try {
    const qs = new URLSearchParams({
      mode: 'yt-resolve',
      artist: track.artist,
      title: track.title,
      duration: String(Math.round(track.duration || 0)),
    })
    const proxyRes = await fetch(`/api/yt-bridge?${qs.toString()}`, { signal })
    const ct = proxyRes.headers.get('content-type') || ''
    if (proxyRes.ok && ct.includes('application/json')) {
      const proxyData = (await proxyRes.json()) as { ids?: string[] }
      const ids = Array.isArray(proxyData.ids) ? proxyData.ids.filter(Boolean) : []
      if (ids.length > 0) {
        cache[cacheKey] = ids
        writeCache(cache)
        return ids
      }
      // Proxy worked cleanly and found 0 valid matches (no need to hit single client key)
      return []
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err
    /* Fall through to direct client lookup in local `vite dev` without serverless */
  }

  const apiKey = getYouTubeApiKey()
  if (!apiKey) return []

  const q = `${track.artist} ${track.title} official audio`
  const url = new URL('https://www.googleapis.com/youtube/v3/search')
  url.searchParams.set('part', 'snippet')
  url.searchParams.set('type', 'video')
  url.searchParams.set('videoEmbeddable', 'true')
  url.searchParams.set('videoCategoryId', '10') // Music category
  url.searchParams.set('maxResults', '5')
  url.searchParams.set('q', q)
  url.searchParams.set('key', apiKey)

  const res = await fetch(url.toString(), { signal })
  if (!res.ok) {
    throw new Error(`YouTube API HTTP ${res.status}`)
  }

  const data = (await res.json()) as {
    items?: Array<{
      id?: { videoId?: string }
      snippet?: { title?: string; liveBroadcastContent?: string }
    }>
  }

  const rawCandidates = (data.items ?? [])
    .filter(item => {
      const vid = item.id?.videoId
      const live = item.snippet?.liveBroadcastContent
      const title = item.snippet?.title || ''
      if (!vid) return false
      if (live === 'live' || live === 'upcoming') return false
      if (LONG_SPAM_RE.test(title)) return false
      return true
    })
    .map(item => item.id!.videoId!)

  if (rawCandidates.length === 0) return []

  // Batch verify exact durations (1 quota unit) to reject >12min loops / 60-hour videos / livestreams
  const maxAllowedSec = track.duration > 720 ? track.duration + 180 : 720
  let ids = rawCandidates
  try {
    const detUrl = new URL('https://www.googleapis.com/youtube/v3/videos')
    detUrl.searchParams.set('part', 'contentDetails,liveStreamingDetails')
    detUrl.searchParams.set('id', rawCandidates.join(','))
    detUrl.searchParams.set('key', apiKey)
    const detRes = await fetch(detUrl.toString(), { signal })
    if (detRes.ok) {
      const detData = (await detRes.json()) as {
        items?: Array<{
          id: string
          contentDetails?: { duration?: string }
          liveStreamingDetails?: { actualStartTime?: string; actualEndTime?: string }
        }>
      }
      const durMap = new Map<string, number>()
      const liveSet = new Set<string>()
      for (const v of detData.items ?? []) {
        durMap.set(v.id, parseIsoDuration(v.contentDetails?.duration))
        if (v.liveStreamingDetails && !v.liveStreamingDetails.actualEndTime) {
          liveSet.add(v.id)
        }
      }
      const valid = rawCandidates.filter(id => {
        if (liveSet.has(id)) return false
        const d = durMap.get(id) ?? 0
        return d >= 25 && d <= maxAllowedSec
      })
      if (valid.length > 0) {
        ids =
          track.duration > 0
            ? [...valid].sort((a, b) => Math.abs((durMap.get(a) ?? 0) - track.duration) - Math.abs((durMap.get(b) ?? 0) - track.duration))
            : valid
      } else {
        ids = []
      }
    }
  } catch {
    /* keep snippet-filtered candidates if duration check fails */
  }

  ids = ids.slice(0, 3)
  if (ids.length > 0) {
    cache[cacheKey] = ids
    writeCache(cache)
  }
  return ids
}

const decodeHtml = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')

const hashHue = (str: string): number => {
  let h = 0
  for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h)
  return Math.abs(h) % 360
}

const searchCache = new Map<string, Track[]>()
const YT_SEARCH_STORAGE = 'sonic:yt-search-cache:v1'

function readSearchStorage(): Record<string, { ts: number; tracks: Track[] }> {
  try {
    const raw = localStorage.getItem(YT_SEARCH_STORAGE)
    return raw ? (JSON.parse(raw) as Record<string, { ts: number; tracks: Track[] }>) : {}
  } catch {
    return {}
  }
}

function writeSearchStorage(key: string, tracks: Track[]) {
  try {
    const store = readSearchStorage()
    store[key] = { ts: Date.now(), tracks }
    const entries = Object.entries(store)
    const trimmed = entries.length > 60 ? Object.fromEntries(entries.slice(-60)) : store
    localStorage.setItem(YT_SEARCH_STORAGE, JSON.stringify(trimmed))
  } catch {
    /* ignore */
  }
}

/** Parses ISO 8601 YouTube duration ("PT3M57S" -> 237 seconds). */
function parseIsoDuration(iso?: string): number {
  if (!iso) return 0
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0)
}

function detectVersion(title: string): Track['version'] {
  const s = title.toLowerCase()
  if (/slowed|reverb/.test(s)) return 'slowed'
  if (/sped[\s-]?up|nightcore/.test(s)) return 'sped-up'
  if (/remix|edit|flip|bootleg/.test(s)) return 'remix'
  if (/live|concert|session|acoustic/.test(s)) return 'live'
  if (/instrumental|karaoke/.test(s)) return 'instrumental'
  return 'original'
}

/**
 * Searches official YouTube Music catalog via YouTube Data API v3 (embeddable music videos).
 * Uses persistent localStorage cache (24h TTL) to protect daily quota, plus a single 1-unit
 * `videos.list` batch call to attach exact real track durations (`3:57`, `2:48`, etc.).
 */
export async function searchYouTubeCatalog(query: string, signal?: AbortSignal): Promise<Track[]> {
  const clean = query.trim()
  if (!clean) return []

  const key = clean.toLowerCase()
  const memHit = searchCache.get(key)
  if (memHit) return memHit

  const persisted = readSearchStorage()[key]
  if (persisted && Date.now() - persisted.ts < 24 * 60 * 60 * 1000 && persisted.tracks.length > 0) {
    searchCache.set(key, persisted.tracks)
    return persisted.tracks
  }

  // 1. Primary: Server-side rotating 3-key YouTube pool + Vercel CDN + Redis cache
  try {
    const proxyRes = await fetch(`/api/yt-bridge?mode=yt-search&q=${encodeURIComponent(clean)}`, { signal })
    const ct = proxyRes.headers.get('content-type') || ''
    if (ct.includes('application/json')) {
      if (proxyRes.status === 429) throw new Error('YT_POOL_QUOTA')
      if (proxyRes.ok) {
        const proxyData = (await proxyRes.json()) as { tracks?: Track[] }
        const tracks = Array.isArray(proxyData.tracks) ? proxyData.tracks : []
        if (tracks.length > 0) {
          searchCache.set(key, tracks)
          writeSearchStorage(key, tracks)
        }
        return tracks
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || (err as Error)?.message === 'YT_POOL_QUOTA') throw err
    /* Fall through to direct client search in local `vite dev` without serverless */
  }

  const apiKey = getYouTubeApiKey()
  if (!apiKey) {
    throw new Error('NO_API_KEY')
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/search')
  url.searchParams.set('part', 'snippet')
  url.searchParams.set('type', 'video')
  url.searchParams.set('videoEmbeddable', 'true')
  url.searchParams.set('videoCategoryId', '10')
  url.searchParams.set('maxResults', '18')
  url.searchParams.set('q', clean)
  url.searchParams.set('key', apiKey)

  const res = await fetch(url.toString(), { signal })
  if (!res.ok) {
    throw new Error(`YouTube API HTTP ${res.status}`)
  }

  const data = (await res.json()) as {
    items?: Array<{
      id?: { videoId?: string }
      snippet?: {
        title?: string
        channelTitle?: string
        thumbnails?: {
          high?: { url?: string }
          medium?: { url?: string }
        }
      }
    }>
  }

  const rawItems = (data.items ?? []).filter(it => it.id?.videoId && it.snippet?.title)

  // Single 1-unit batch call to attach exact durations for all search results!
  const durations = new Map<string, number>()
  const ids = rawItems.map(it => it.id!.videoId!).join(',')
  if (ids) {
    try {
      const dUrl = new URL('https://www.googleapis.com/youtube/v3/videos')
      dUrl.searchParams.set('part', 'contentDetails')
      dUrl.searchParams.set('id', ids)
      dUrl.searchParams.set('key', apiKey)
      const dRes = await fetch(dUrl.toString(), { signal })
      if (dRes.ok) {
        const dData = (await dRes.json()) as {
          items?: Array<{ id?: string; contentDetails?: { duration?: string } }>
        }
        for (const item of dData.items ?? []) {
          if (item.id) durations.set(item.id, parseIsoDuration(item.contentDetails?.duration))
        }
      }
    } catch {
      /* keep 0 fallback if duration call fails */
    }
  }

  const tracks: Track[] = rawItems.map(it => {
    const id = it.id!.videoId!
    const title = decodeHtml(it.snippet!.title!)
    const rawChannel = decodeHtml(it.snippet!.channelTitle || 'YouTube Music')
    const artist = rawChannel.replace(/\s*-\s*Topic$/i, '')
    const artwork =
      it.snippet?.thumbnails?.high?.url ||
      it.snippet?.thumbnails?.medium?.url ||
      `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
    return {
      id: `yt-${id}`,
      title,
      artist,
      duration: durations.get(id) || 0,
      hue: hashHue(`${id}${artist}`),
      version: detectVersion(title),
      src: '',
      youtubeId: id,
      artwork,
    }
  })

  if (tracks.length > 0) {
    searchCache.set(key, tracks)
    writeSearchStorage(key, tracks)
  }
  return tracks
}

const YT_TAGS_CACHE_KEY = 'sonic:yt-tags:v1'

function readTagsCache(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(YT_TAGS_CACHE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, string[]>) : {}
  } catch {
    return {}
  }
}

/**
 * Fetches the real YouTube micro-genre tags for a videoId using `videos.list` (costs only 1 quota unit!).
 * Lets Sonic accurately match niche/underground genres (breakcore, webcore, stress relief, ambient, etc.)
 * without mood swings or hardcoded artist lists.
 */
export async function fetchYouTubeVideoTags(videoId: string, signal?: AbortSignal): Promise<string[]> {
  if (!videoId) return []
  const cache = readTagsCache()
  if (cache[videoId]) return cache[videoId]

  const apiKey = getYouTubeApiKey()
  if (!apiKey) return []

  try {
    const url = new URL('https://www.googleapis.com/youtube/v3/videos')
    url.searchParams.set('part', 'snippet')
    url.searchParams.set('id', videoId)
    url.searchParams.set('key', apiKey)

    const res = await fetch(url.toString(), { signal })
    if (!res.ok) return []
    const data = (await res.json()) as {
      items?: Array<{ snippet?: { tags?: string[] } }>
    }

    const noiseRe = /^(music|song|audio|video|official|lyrics?|hd|4k|vevo|youtube|new|202\d|201\d|full|track|mv)$/i
    const tags = (data.items?.[0]?.snippet?.tags ?? [])
      .map(t => t.trim())
      .filter(t => t.length >= 3 && t.length <= 28 && !noiseRe.test(t))
      .slice(0, 8)

    cache[videoId] = tags
    try {
      const entries = Object.entries(cache)
      const trimmed = entries.length > 300 ? Object.fromEntries(entries.slice(-300)) : cache
      localStorage.setItem(YT_TAGS_CACHE_KEY, JSON.stringify(trimmed))
    } catch {
      /* ignore */
    }
    return tags
  } catch {
    return []
  }
}

let apiPromise: Promise<NonNullable<Window['YT']>> | null = null

/** Lazily loads Google's official YouTube IFrame Player API script once. */
export function loadYouTubeIframeAPI(): Promise<NonNullable<Window['YT']>> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiPromise) return apiPromise

  apiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.()
      if (window.YT?.Player) resolve(window.YT)
      else reject(new Error('YouTube IFrame API failed to initialize'))
    }

    const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]')
    if (!existing) {
      const tag = document.createElement('script')
      tag.src = 'https://www.youtube.com/iframe_api'
      tag.async = true
      tag.onerror = () => {
        apiPromise = null
        reject(new Error('Failed to load YouTube IFrame API'))
      }
      document.head.appendChild(tag)
    }
  })

  return apiPromise
}
