import { extractArtistAndTitle } from './tasteEngine'
import type { Track } from '../types'

export interface LyricLine {
  time: number
  text: string
}

export interface LyricsData {
  synced: LyricLine[]
  plain: string[]
  instrumental: boolean
  source: 'lrclib'
}

const cache = new Map<string, LyricsData | null>()

const TIME_TAG_RE = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g

/** Parses LRC formatted synced lyrics into sorted timestamped lines. */
export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = []
  for (const raw of lrc.split(/\r?\n/)) {
    const matches = [...raw.matchAll(TIME_TAG_RE)]
    if (!matches.length) continue
    const text = raw.replace(TIME_TAG_RE, '').trim()
    if (!text) continue
    for (const m of matches) {
      const min = Number(m[1])
      const sec = Number(m[2])
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0
      lines.push({ time: min * 60 + sec + frac, text })
    }
  }
  return lines.sort((a, b) => a.time - b.time)
}

interface LrcLibItem {
  syncedLyrics?: string | null
  plainLyrics?: string | null
  instrumental?: boolean
}

function toLyricsData(item: LrcLibItem): LyricsData | null {
  if (item.instrumental) {
    return { synced: [], plain: [], instrumental: true, source: 'lrclib' }
  }
  const synced = item.syncedLyrics ? parseLrc(item.syncedLyrics) : []
  const plain = item.plainLyrics
    ? item.plainLyrics
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(Boolean)
    : []
  if (!synced.length && !plain.length) return null
  return { synced, plain, instrumental: false, source: 'lrclib' }
}

/**
 * Fetches free time-synced (or plain) lyrics from LRCLIB (zero API key, CORS enabled).
 * Tries exact artist+track lookup first, then falls back to LRCLIB fuzzy search.
 */
export async function fetchLyrics(track: Track, signal?: AbortSignal): Promise<LyricsData | null> {
  const { artist, title } = extractArtistAndTitle(track)
  const key = `${artist.toLowerCase()}::${title.toLowerCase()}`
  if (cache.has(key)) return cache.get(key) ?? null

  // 1. Exact lookup
  try {
    const exactUrl = new URL('https://lrclib.net/api/get')
    exactUrl.searchParams.set('artist_name', artist)
    exactUrl.searchParams.set('track_name', title)
    if (track.duration > 20) exactUrl.searchParams.set('duration', String(Math.round(track.duration)))

    const res = await fetch(exactUrl.toString(), { signal })
    if (res.ok) {
      const data = toLyricsData((await res.json()) as LrcLibItem)
      if (data) {
        cache.set(key, data)
        return data
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return null
  }

  // 2. Fuzzy search fallback (handles slight title/artist formatting differences)
  try {
    const searchUrl = new URL('https://lrclib.net/api/search')
    searchUrl.searchParams.set('q', `${artist} ${title}`.trim())
    const res = await fetch(searchUrl.toString(), { signal })
    if (res.ok) {
      const list = (await res.json()) as LrcLibItem[]
      // Prefer an entry that actually has synced lyrics
      const best = list.find(x => x.syncedLyrics) ?? list.find(x => x.plainLyrics) ?? list[0]
      const data = best ? toLyricsData(best) : null
      cache.set(key, data)
      return data
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return null
  }

  cache.set(key, null)
  return null
}
