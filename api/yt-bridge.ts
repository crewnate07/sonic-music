// Vercel Serverless Function: Cross-Platform Queue Bridge + Invisible Multi-AI Curator (`/api/yt-bridge`)
// Tier 1: Single MusicBrainz seed lookup (2.5s timeout + proper User-Agent) -> ListenBrainz `similar-recordings`
// Tier 2: Deezer Public API (`/search` -> `/artist/{id}/radio` + `/related`)
// Tier 3 (Smart-Triggered Invisible AI Curator): Groq / Google Gemini / NVIDIA NIM / OpenRouter
//         Triggered ONLY on: (a) Fallback < 4 tracks, (b) Vibe Rescue (>= 2 skips), or (c) Niche/Edited seed tracks.
// Returns metadata ONLY — client lazily resolves YouTube IDs 1 track at a time to preserve YouTube API quota.

interface DeezerArtist {
  id: number
  name: string
}

interface DeezerAlbum {
  title?: string
  cover_xl?: string
  cover_big?: string
  cover_medium?: string
  cover_small?: string
}

interface DeezerTrack {
  id: number
  title: string
  duration: number
  rank?: number
  preview?: string
  artist?: DeezerArtist
  album?: DeezerAlbum
}

interface DeezerPlaylist {
  id: number
  title: string
  nb_tracks?: number
}

interface DeezerList<T> {
  data?: T[]
}

interface YTPlaylistSearchItem {
  id?: { playlistId?: string }
  snippet?: { title?: string; channelTitle?: string }
}

interface YTCommunityItem {
  snippet?: {
    title?: string
    videoOwnerChannelTitle?: string
    channelTitle?: string
    resourceId?: { videoId?: string }
    thumbnails?: { medium?: { url: string }; high?: { url: string } }
  }
}

interface ListenBrainzSimilarRecording {
  recording_name?: string
  artist_name?: string
  score?: number
}

interface TrackRef {
  title: string
  artist: string
}

interface BridgeTrack {
  id: string
  youtubeId?: string
  title: string
  artist: string
  album?: string
  duration: number
  hue: number
  version: 'original' | 'remix' | 'sped-up' | 'slowed' | 'live' | 'instrumental'
  src: string
  thumb?: string
  artwork?: string
  downloadAllowed: false
  source: 'bridge' | 'ai' | 'youtube'
  sourceLabel: string
}

interface AIProviderSpec {
  name: string
  kind: 'openai' | 'gemini'
  url: string
  apiKey: string
  model: string
  extraHeaders?: Record<string, string>
}

const LB_ALGO = 'session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30'
const MB_UA = 'SonicMusic/2.0 (https://sonic-music-one.vercel.app)'

const NICHE_VERSION_RE = /\b(slowed|reverb|sped\s*up|speed\s*up|nightcore|remix|instrumental|8d|bass\s*boosted)\b/i
const NICHE_CURATION_RE =
  /\b(slowed|reverb|sped\s*up|speed\s*up|nightcore|mashup|ambient|liminal|dreamcore|breakcore|phonk|archive|8d|lo-?fi)\b/i

const AI_SYSTEM_PROMPT = `Kamu adalah kurator musik profesional yang ahli di semua genre — dari pop-rock/indie/R&B sampai underground & micro-genre (ambient, liminal, atmospheric phonk, breakcore, dreamcore, lo-fi, slowed/reverb). Tugasmu menyusun 8 rekomendasi lagu lanjutan yang sangat cocok secara tekstur audio, tempo, atmosfer, dan energi dengan lagu nowPlaying.
Aturan ketat:
1. PRIORITAS UTAMA adalah cocok dengan genre, tempo, dan energi lagu nowPlaying! Jika nowPlaying upbeat/pop-rock (misalnya WALK THE MOON), rekomendasikan lagu upbeat/pop-rock/indie-pop yang setara — JANGAN pernah menyisipkan lagu ambient/sedih/eksperimental. Sebaliknya jika nowPlaying underground/ambient/liminal/slowed, JANGAN menyisipkan lagu pop mainstream generik.
2. Gunakan youtubeMusicTopArtists / recentHistory hanya sebagai referensi tambahan jika selaras dengan energi nowPlaying.
3. Hindari lagu, artis, dan karakter suara yang mirip dengan daftar skippedTracks.
4. WAJIB hanya keluarkan lagu dan artis NYATA yang sudah resmi rilis (DILARANG KERAS mengarang judul fiktif atau kolaborasi palsu).
5. Jangan mengulang lagu dari excludeTitles atau recentHistory, dan maksimal 1 lagu per artis.
6. Jawab HANYA dengan JSON valid tanpa teks tambahan: {"tracks":[{"title":"...","artist":"..."}]}.`

const hashHue = (str: string): number => {
  let h = 0
  for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h)
  return Math.abs(h) % 360
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const normalizeKey = (artist: string, title: string) => `${norm(artist)}|${norm(title)}`

function detectVersion(title: string): BridgeTrack['version'] {
  const t = title.toLowerCase()
  if (/slowed|reverb/.test(t)) return 'slowed'
  if (/sped\s*up|speed\s*up|nightcore/.test(t)) return 'sped-up'
  if (/remix|edit|flip|bootleg|mashup/.test(t)) return 'remix'
  if (/instrumental/.test(t)) return 'instrumental'
  if (/\blive\b/.test(t)) return 'live'
  return 'original'
}

/**
 * Strips upload noise like `(Official Audio)` / `[4K]` / `(Lyrics)` while
 * PRESERVING niche version markers (`slowed`, `reverb`, `sped up`, `remix`).
 */
function sanitizeTitle(raw: string): string {
  return raw
    .replace(/[\[(]([^)\]]*)[\])]/g, (full, inner: string) => (NICHE_VERSION_RE.test(inner) ? full : ''))
    .replace(/\b(official\s*(music\s*)?(video|audio|lyric\s*video|visualizer)|4k|hd|hq|lyrics?)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanArtist(raw: string): string {
  return raw
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*(?:feat\.?|ft\.?)\s+.*$/i, '')
    .replace(/\s*&\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

async function fetchJson<T>(
  url: string,
  opts: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number } = {},
): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 3500)
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: { Accept: 'application/json', ...opts.headers },
      body: opts.body,
      signal: controller.signal,
    })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function toBridgeTrack(d: DeezerTrack, source: 'bridge' | 'ai', sourceLabel: string): BridgeTrack {
  const artist = d.artist?.name || 'Unknown Artist'
  const title = sanitizeTitle(d.title) || d.title
  return {
    id: `${source === 'ai' ? 'ai-dz' : 'dz'}-${d.id}`,
    title,
    artist,
    album: d.album?.title || undefined,
    duration: Math.round(d.duration || 0),
    hue: hashHue(`${d.id}${artist}`),
    version: detectVersion(title),
    src: d.preview || '',
    thumb: d.album?.cover_medium || d.album?.cover_small || undefined,
    artwork: d.album?.cover_big || d.album?.cover_xl || d.album?.cover_medium || undefined,
    downloadAllowed: false,
    source,
    sourceLabel,
  }
}

const GENERIC_PLAYLIST_RE = /\b(top\s*50|top\s*100|billboard|viral\s*hits|workout\s*hits|radio\s*hits|1\s*hour|full\s*album|compilation)\b/i
const LONG_VIDEO_SPAM_RE = /\b(\d+\s*(hours?|hrs?|h\b)|full\s*album|live\s*stream|24\/7|sleep\s*music|study\s*mix|compilation|playlist|nonstop|podcast)\b/i

const exhaustedYtKeys = new Map<string, number>()

function getYouTubeKeyPool(): string[] {
  const combined = [
    process.env.YOUTUBE_API_KEYS || '',
    process.env.YOUTUBE_API_KEY || '',
    process.env.VITE_YOUTUBE_API_KEY || '',
  ]
    .join(',')
    .split(/[\s,;]+/)
    .map(k => k.trim())
    .filter(k => k.startsWith('AIza'))
  const unique = [...new Set(combined)]
  const now = Date.now()
  const fresh = unique.filter(k => (exhaustedYtKeys.get(k) || 0) <= now)
  const cooled = unique.filter(k => (exhaustedYtKeys.get(k) || 0) > now)
  return [...fresh, ...cooled]
}

async function fetchYouTubeWithPool<T>(urlWithoutKey: string, timeoutMs = 3000): Promise<T | null> {
  const keys = getYouTubeKeyPool()
  if (keys.length === 0) return null

  const sep = urlWithoutKey.includes('?') ? '&' : '?'
  for (const key of keys) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(`${urlWithoutKey}${sep}key=${encodeURIComponent(key)}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      if (res.status === 429 || res.status === 403) {
        // Mark key exhausted for 15 min on this warm instance and immediately rotate to next key!
        exhaustedYtKeys.set(key, Date.now() + 15 * 60 * 1000)
        continue
      }
      if (!res.ok) continue
      return (await res.json()) as T
    } catch {
      continue
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

function getOptionalRedisConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim().replace(/\/+$/, '')
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim()
  return url && token ? { url, token } : null
}

async function optionalRedisGet<T>(key: string): Promise<T | null> {
  const cfg = getOptionalRedisConfig()
  if (!cfg) return null
  try {
    const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
    })
    if (!res.ok) return null
    const data = (await res.json()) as { result?: string | null }
    return typeof data.result === 'string' ? (JSON.parse(data.result) as T) : null
  } catch {
    return null
  }
}

async function optionalRedisSetEx(key: string, value: unknown, ttlSec: number): Promise<void> {
  const cfg = getOptionalRedisConfig()
  if (!cfg) return
  try {
    await fetch(cfg.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['SET', key, JSON.stringify(value), 'EX', ttlSec]),
    })
  } catch {
    /* ignore optional cache errors */
  }
}

function parseIsoSec(iso?: string): number {
  if (!iso) return 0
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0
}

const decodeHtmlEntities = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')

/** Resolves a track to up to 3 duration-verified embeddable YouTube IDs using the rotating key pool + Redis cache. */
async function resolveYouTubeTrackServer(artist: string, title: string, expectedDur: number): Promise<string[]> {
  const cleanA = cleanArtist(artist)
  const cleanT = sanitizeTitle(title) || title
  const cacheKey = `sonic:yt:resolve:${norm(cleanA)}|${norm(cleanT)}`
  const cached = await optionalRedisGet<string[]>(cacheKey)
  if (Array.isArray(cached) && cached.length > 0) return cached

  const q = `${cleanA} ${cleanT}`.trim()
  if (!q) return []

  const searchData = await fetchYouTubeWithPool<{
    items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string; liveBroadcastContent?: string } }>
  }>(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=5&q=${encodeURIComponent(q)}`,
    3200,
  )

  const rawCandidates = (searchData?.items ?? [])
    .filter(item => {
      const vid = item.id?.videoId
      const live = item.snippet?.liveBroadcastContent
      const t = item.snippet?.title || ''
      if (!vid || live === 'live' || live === 'upcoming') return false
      if (LONG_VIDEO_SPAM_RE.test(t)) return false
      return true
    })
    .map(item => item.id!.videoId!)

  if (rawCandidates.length === 0) return []

  const maxAllowedSec = expectedDur > 720 ? expectedDur + 180 : 720
  const detData = await fetchYouTubeWithPool<{
    items?: Array<{
      id: string
      contentDetails?: { duration?: string }
      liveStreamingDetails?: { actualEndTime?: string }
    }>
  }>(
    `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,liveStreamingDetails&id=${encodeURIComponent(rawCandidates.join(','))}`,
    2400,
  )

  let ids = rawCandidates
  if (detData?.items?.length) {
    const durMap = new Map<string, number>()
    const liveSet = new Set<string>()
    for (const v of detData.items) {
      durMap.set(v.id, parseIsoSec(v.contentDetails?.duration))
      if (v.liveStreamingDetails && !v.liveStreamingDetails.actualEndTime) liveSet.add(v.id)
    }
    const valid = rawCandidates.filter(id => {
      if (liveSet.has(id)) return false
      const d = durMap.get(id) ?? 0
      return d >= 25 && d <= maxAllowedSec
    })
    ids =
      valid.length > 0
        ? expectedDur > 0
          ? [...valid].sort((a, b) => Math.abs((durMap.get(a) ?? 0) - expectedDur) - Math.abs((durMap.get(b) ?? 0) - expectedDur))
          : valid
        : []
  }

  const finalIds = ids.slice(0, 3)
  if (finalIds.length > 0) {
    void optionalRedisSetEx(cacheKey, finalIds, 60 * 60 * 24 * 30) // 30 days
  }
  return finalIds
}

/** Searches YouTube full-track catalog via rotating key pool + Redis cache, filtering out livestreams & >15m loops. */
async function searchYouTubeCatalogServer(query: string): Promise<BridgeTrack[] | null> {
  const clean = query.trim()
  if (!clean) return []
  const cacheKey = `sonic:yt:search:${norm(clean)}`
  const cached = await optionalRedisGet<BridgeTrack[]>(cacheKey)
  if (Array.isArray(cached) && cached.length > 0) return cached

  const searchData = await fetchYouTubeWithPool<{
    items?: Array<{
      id?: { videoId?: string }
      snippet?: {
        title?: string
        channelTitle?: string
        liveBroadcastContent?: string
        thumbnails?: { high?: { url: string }; medium?: { url: string }; default?: { url: string } }
      }
    }>
  }>(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=16&q=${encodeURIComponent(clean)}`,
    3500,
  )
  if (!searchData) return null // signals pool exhausted -> client falls back to Deezer catalog

  const items = (searchData.items ?? []).filter(
    it => it.id?.videoId && it.snippet?.liveBroadcastContent !== 'live' && it.snippet?.liveBroadcastContent !== 'upcoming',
  )
  if (items.length === 0) return []

  const ids = items.map(it => it.id!.videoId!)
  const detData = await fetchYouTubeWithPool<{
    items?: Array<{ id: string; contentDetails?: { duration?: string } }>
  }>(
    `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(ids.join(','))}`,
    2500,
  )
  const durMap = new Map<string, number>()
  for (const v of detData?.items ?? []) {
    durMap.set(v.id, parseIsoSec(v.contentDetails?.duration))
  }

  const tracks: BridgeTrack[] = []
  for (const it of items) {
    const vid = it.id!.videoId!
    const rawT = decodeHtmlEntities(it.snippet?.title || 'Untitled')
    const dur = durMap.get(vid) ?? 0
    if (dur > 900) continue // skip >15min mixes / 60-hour streams
    if (LONG_VIDEO_SPAM_RE.test(rawT) && dur === 0) continue

    const ch = cleanArtist(decodeHtmlEntities(it.snippet?.channelTitle || 'YouTube Music')) || 'YouTube Music'
    let artist = ch
    let title = sanitizeTitle(rawT) || rawT
    const sep = title.match(/\s[-–—]\s/)
    if (sep && sep.index !== undefined && sep.index > 1 && sep.index < 42) {
      const left = cleanArtist(title.slice(0, sep.index))
      const right = sanitizeTitle(title.slice(sep.index + sep[0].length))
      if (left && right) {
        artist = left
        title = right
      }
    }
    const thumb = it.snippet?.thumbnails?.medium?.url || it.snippet?.thumbnails?.default?.url
    const artwork = it.snippet?.thumbnails?.high?.url || thumb
    tracks.push({
      id: `yt-${vid}`,
      youtubeId: vid,
      title,
      artist,
      duration: dur,
      hue: hashHue(`${vid}${artist}`),
      version: detectVersion(title),
      src: '',
      thumb,
      artwork,
      downloadAllowed: false,
      source: 'youtube',
      sourceLabel: 'YouTube',
    })
  }

  if (tracks.length > 0) {
    void optionalRedisSetEx(cacheKey, tracks, 60 * 60 * 24) // 24 hours
  }
  return tracks
}

/**
 * Spotify-Style Community Playlist Co-Occurrence (Deezer Public API — 100% Free, Zero Quota):
 * Finds small-to-medium human-curated playlists containing the seed track/artist,
 * weights verified anchor playlists higher, and ranks tracks by cross-playlist co-occurrence.
 */
async function fetchDeezerCommunityCoOccurrence(
  artist: string,
  title: string,
  opts: {
    seedTitleKey: string
    seedArtistKey: string
    excludeTitleKeys: Set<string>
    excludePairKeys: Set<string>
    skippedArtists: Set<string>
  },
): Promise<BridgeTrack[]> {
  const query = `${artist} ${title}`.trim()
  if (!query) return []

  let plRes = await fetchJson<DeezerList<DeezerPlaylist>>(
    `https://api.deezer.com/search/playlist?q=${encodeURIComponent(query)}&limit=10`,
    { timeoutMs: 2200 },
  )
  let candidates = (plRes?.data ?? []).filter(
    p => p?.id && (!p.nb_tracks || (p.nb_tracks >= 6 && p.nb_tracks <= 280)) && !GENERIC_PLAYLIST_RE.test(p.title || ''),
  )

  if (candidates.length < 2 && artist) {
    plRes = await fetchJson<DeezerList<DeezerPlaylist>>(
      `https://api.deezer.com/search/playlist?q=${encodeURIComponent(artist)}&limit=10`,
      { timeoutMs: 2200 },
    )
    const extra = (plRes?.data ?? []).filter(
      p => p?.id && (!p.nb_tracks || (p.nb_tracks >= 6 && p.nb_tracks <= 280)) && !GENERIC_PLAYLIST_RE.test(p.title || ''),
    )
    const seenPl = new Set(candidates.map(c => c.id))
    for (const e of extra) {
      if (!seenPl.has(e.id)) {
        seenPl.add(e.id)
        candidates.push(e)
      }
    }
  }

  const pickedPlaylists = candidates.slice(0, 4)
  if (pickedPlaylists.length === 0) return []

  const batches = await Promise.all(
    pickedPlaylists.map(pl =>
      fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/playlist/${pl.id}/tracks?limit=45`, {
        timeoutMs: 2200,
      }),
    ),
  )

  // Score tracks by co-occurrence across playlists (anchor playlists containing seed get 3x weight!)
  const scoreMap = new Map<number, { track: DeezerTrack; score: number; count: number }>()

  for (const batch of batches) {
    const items = batch?.data ?? []
    if (items.length === 0) continue

    const isAnchor = items.some(t => {
      const aKey = norm(t.artist?.name || '')
      const tKey = norm(t.title || '')
      return (
        (opts.seedTitleKey.length >= 4 && tKey.includes(opts.seedTitleKey)) ||
        (opts.seedArtistKey.length >= 3 && aKey === opts.seedArtistKey)
      )
    })
    const weight = isAnchor ? 3 : 1

    const seenInThisPl = new Set<number>()
    for (const t of items) {
      if (!t?.id || !t.title || seenInThisPl.has(t.id)) continue
      seenInThisPl.add(t.id)
      const aKey = norm(t.artist?.name || '')
      const tKey = norm(t.title)
      if (!tKey || (opts.seedTitleKey.length >= 4 && tKey.includes(opts.seedTitleKey))) continue
      if (aKey && opts.skippedArtists.has(aKey)) continue
      if (opts.excludeTitleKeys.has(tKey) || opts.excludePairKeys.has(normalizeKey(t.artist?.name || '', t.title))) {
        continue
      }

      const prev = scoreMap.get(t.id)
      if (prev) {
        prev.score += weight + 4 // strong multi-playlist co-occurrence bonus!
        prev.count += 1
      } else {
        scoreMap.set(t.id, { track: t, score: weight + Math.random() * 0.9, count: 1 })
      }
    }
  }

  const ranked = [...scoreMap.values()].sort((a, b) => b.score - a.score)
  const out: BridgeTrack[] = []
  const artistCounts = new Map<string, number>()

  for (const entry of ranked) {
    if (out.length >= 12) break
    const aKey = norm(entry.track.artist?.name || '')
    const c = artistCounts.get(aKey) || 0
    if (c >= 2) continue
    artistCounts.set(aKey, c + 1)
    out.push(toBridgeTrack(entry.track, 'bridge', 'Community Mix'))
  }

  return out
}

/**
 * YouTube Public Community Playlists Co-Occurrence:
 * Finds human-curated YouTube playlists for underground / slowed+reverb / YouTube-only tracks.
 * Every returned track ALREADY has its real `youtubeId` (0 search quota spent when played!).
 */
async function fetchYouTubeCommunityPlaylists(
  artist: string,
  title: string,
  opts: {
    seedTitleKey: string
    excludeTitleKeys: Set<string>
    excludePairKeys: Set<string>
    skippedArtists: Set<string>
  },
): Promise<BridgeTrack[]> {
  if (getYouTubeKeyPool().length === 0) return []

  const query = `${artist} ${title} playlist`.trim()
  const searchRes = await fetchYouTubeWithPool<{ items?: YTPlaylistSearchItem[] }>(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=playlist&maxResults=4&q=${encodeURIComponent(query)}`,
    2200,
  )

  const playlistIds = (searchRes?.items ?? [])
    .filter(p => p.id?.playlistId && !GENERIC_PLAYLIST_RE.test(p.snippet?.title || ''))
    .map(p => p.id!.playlistId!)
    .slice(0, 3)

  if (playlistIds.length === 0) return []

  const batches = await Promise.all(
    playlistIds.map(pid =>
      fetchYouTubeWithPool<{ items?: YTCommunityItem[] }>(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=25&playlistId=${encodeURIComponent(pid)}`,
        2200,
      ),
    ),
  )

  const scoreMap = new Map<string, { track: BridgeTrack; score: number }>()
  for (const batch of batches) {
    const items = batch?.items ?? []
    const seenInPl = new Set<string>()
    for (const it of items) {
      const vid = it.snippet?.resourceId?.videoId
      const rawT = it.snippet?.title || ''
      if (!vid || seenInPl.has(vid) || !rawT || rawT === 'Deleted video' || rawT === 'Private video') continue
      if (/\b(1\s*hour|full\s*album|mix\s*tape|playlist|compilation|podcast)\b/i.test(rawT)) continue
      seenInPl.add(vid)

      const ch = cleanArtist(it.snippet?.videoOwnerChannelTitle || it.snippet?.channelTitle || '') || 'YouTube'
      let parsedArtist = ch
      let parsedTitle = sanitizeTitle(rawT) || rawT
      const sep = parsedTitle.match(/\s[-–—]\s/)
      if (sep && sep.index !== undefined && sep.index > 1 && sep.index < 42) {
        const left = cleanArtist(parsedTitle.slice(0, sep.index))
        const right = sanitizeTitle(parsedTitle.slice(sep.index + sep[0].length))
        if (left && right) {
          parsedArtist = left
          parsedTitle = right
        }
      }

      const aKey = norm(parsedArtist)
      const tKey = norm(parsedTitle)
      if (!tKey || (opts.seedTitleKey.length >= 4 && tKey.includes(opts.seedTitleKey))) continue
      if (aKey && opts.skippedArtists.has(aKey)) continue
      if (opts.excludeTitleKeys.has(tKey) || opts.excludePairKeys.has(normalizeKey(parsedArtist, parsedTitle))) {
        continue
      }

      const prev = scoreMap.get(vid)
      if (prev) {
        prev.score += 5
      } else {
        const thumb = it.snippet?.thumbnails?.medium?.url
        const artwork = it.snippet?.thumbnails?.high?.url || thumb
        scoreMap.set(vid, {
          score: 1 + Math.random() * 0.8,
          track: {
            id: `yt-${vid}`,
            youtubeId: vid,
            title: parsedTitle,
            artist: parsedArtist,
            duration: 0,
            hue: hashHue(`${vid}${parsedArtist}`),
            version: detectVersion(parsedTitle),
            src: '',
            thumb,
            artwork,
            downloadAllowed: false,
            source: 'youtube',
            sourceLabel: 'Community YT',
          },
        })
      }
    }
  }

  const ranked = [...scoreMap.values()].sort((a, b) => b.score - a.score)
  const preFiltered: BridgeTrack[] = []
  const artistCounts = new Map<string, number>()
  for (const entry of ranked) {
    if (preFiltered.length >= 14) break
    const aKey = norm(entry.track.artist)
    const c = artistCounts.get(aKey) || 0
    if (c >= 2) continue
    artistCounts.set(aKey, c + 1)
    preFiltered.push(entry.track)
  }

  // Batch verify real durations (1 quota unit) to strictly reject >12min loops / 60-hour streams!
  const vidIds = preFiltered.map(t => t.youtubeId).filter((id): id is string => Boolean(id))
  if (vidIds.length === 0) return []
  const durRes = await fetchYouTubeWithPool<{ items?: Array<{ id: string; contentDetails?: { duration?: string } }> }>(
    `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(vidIds.join(','))}`,
    2000,
  )
  const durMap = new Map<string, number>()
  for (const v of durRes?.items ?? []) {
    const m = v.contentDetails?.duration?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
    const sec = m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0
    durMap.set(v.id, sec)
  }

  return preFiltered
    .map(t => ({ ...t, duration: durMap.get(t.youtubeId || '') || 0 }))
    .filter(t => t.duration >= 25 && t.duration <= 720)
    .slice(0, 10)
}

/**
 * Tier 1: Strictly ONE MusicBrainz seed lookup (2.5s timeout + proper User-Agent)
 * followed by ListenBrainz `similar-recordings`. Immediately bypassed for niche/edited titles.
 */
async function fetchListenBrainzSeedMatches(artist: string, title: string): Promise<DeezerTrack[]> {
  if (!artist || !title || NICHE_VERSION_RE.test(title)) return []

  const mbQuery = `recording:"${title.replace(/"/g, '')}" AND artist:"${artist.replace(/"/g, '')}"`
  const mbUrl = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(mbQuery)}&limit=1&fmt=json`

  const mb = await fetchJson<{ recordings?: Array<{ id?: string }> }>(mbUrl, {
    headers: { 'User-Agent': MB_UA },
    timeoutMs: 2200,
  })
  const mbid = mb?.recordings?.[0]?.id
  if (!mbid) return []

  const lbUrl = `https://labs.api.listenbrainz.org/similar-recordings/json?recording_mbids=${encodeURIComponent(mbid)}&algorithm=${LB_ALGO}`
  const similar = await fetchJson<ListenBrainzSimilarRecording[]>(lbUrl, { timeoutMs: 2400 })
  const items = (similar ?? []).filter(t => t.recording_name && t.artist_name)
  if (!items.length) return []

  const resolved = await Promise.all(
    shuffle(items.slice(0, 16))
      .slice(0, 6)
      .map(async item => {
        const q = `${item.artist_name} ${item.recording_name}`
        const dz = await fetchJson<DeezerList<DeezerTrack>>(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=1`,
          { timeoutMs: 2200 },
        )
        return dz?.data?.[0] ?? null
      }),
  )
  return resolved.filter((t): t is DeezerTrack => Boolean(t))
}

/** Builds ordered list of configured server-side AI providers (silently empty if no keys set). */
function getConfiguredAIProviders(seedKey: string): AIProviderSpec[] {
  const list: AIProviderSpec[] = []

  // 1. Groq (blazing fast ~0.8s on LPU)
  const groqKey = process.env.GROQ_API_KEY?.trim()
  if (groqKey) {
    list.push({
      name: 'groq',
      kind: 'openai',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: groqKey,
      model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b',
    })
  }

  // 2. OpenRouter (multi-model free router)
  const orKey = process.env.OPENROUTER_API_KEY?.trim()
  if (orKey) {
    list.push({
      name: 'openrouter',
      kind: 'openai',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: orKey,
      model: process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free',
      extraHeaders: {
        'HTTP-Referer': 'https://sonic-music-one.vercel.app',
        'X-Title': 'Sonic Music',
      },
    })
  }

  // 3. NVIDIA NIM (fast edge/flash model backup)
  const nvidiaKey = process.env.NVIDIA_API_KEY?.trim()
  if (nvidiaKey) {
    list.push({
      name: 'nvidia',
      kind: 'openai',
      url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      apiKey: nvidiaKey,
      model: process.env.NVIDIA_MODEL?.trim() || 'nvidia/nemotron-3.5-bolt-e4b',
    })
  }

  // 4. Google Gemini (AI Studio `AIza...` or Vertex Express `AQ...`)
  const geminiKey = process.env.GEMINI_API_KEY?.trim()
  if (geminiKey) {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash'
    const isVertexExpress = geminiKey.startsWith('AQ.')
    const url = isVertexExpress
      ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`
      : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`
    list.push({ name: 'gemini', kind: 'gemini', url, apiKey: geminiKey, model })
  }

  if (list.length > 1 && process.env.AI_STRATEGY?.toLowerCase() === 'round-robin') {
    const shift = (Math.floor(Date.now() / 60000) + hashHue(seedKey)) % list.length
    return [...list.slice(shift), ...list.slice(0, shift)]
  }
  return list
}

function parseAITracksJson(raw: string): TrackRef[] {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned
  try {
    const parsed = JSON.parse(slice) as { tracks?: Array<{ title?: unknown; artist?: unknown }> }
    if (!Array.isArray(parsed.tracks)) return []
    return parsed.tracks
      .map(item => ({
        title: typeof item?.title === 'string' ? item.title.trim() : '',
        artist: typeof item?.artist === 'string' ? item.artist.trim() : '',
      }))
      .filter(t => t.title.length >= 2 && t.artist.length >= 2)
      .slice(0, 10)
  } catch {
    return []
  }
}

async function callSingleAIProvider(
  spec: AIProviderSpec,
  userPrompt: string,
  timeoutMs: number,
): Promise<TrackRef[]> {
  if (spec.kind === 'gemini') {
    const data = await fetchJson<{
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }>(spec.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.65,
          maxOutputTokens: 450,
          responseMimeType: 'application/json',
        },
      }),
      timeoutMs,
    })
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
    return text ? parseAITracksJson(text) : []
  }

  // OpenAI-compatible (Groq, OpenRouter, NVIDIA NIM)
  const payload: Record<string, unknown> = {
    model: spec.model,
    temperature: 0.65,
    max_tokens: 900,
    messages: [
      { role: 'system', content: AI_SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
  }
  // Keep reasoning effort low on gpt-oss so it responds in ~0.8s with complete JSON content
  if (spec.name === 'groq' && spec.model.includes('gpt-oss')) {
    payload.reasoning_effort = 'low'
  } else if (spec.name === 'openrouter' && spec.model !== 'openrouter/free') {
    payload.response_format = { type: 'json_object' }
  }

  const data = await fetchJson<{
    choices?: Array<{ message?: { content?: string } }>
  }>(spec.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${spec.apiKey}`,
      ...spec.extraHeaders,
    },
    body: JSON.stringify(payload),
    timeoutMs,
  })
  const text = data?.choices?.[0]?.message?.content
  return text ? parseAITracksJson(text) : []
}

/**
 * Lightweight parallel enrichment of AI suggestions via Deezer -> iTunes.
 * Allows up to 4 ultra-underground tracks (unmatched on Deezer/iTunes) to pass through
 * so the client plays them seamlessly via lazy-resolve YouTube IFrame + auto-skip protection.
 */
async function enrichAISuggestions(
  suggestions: TrackRef[],
  opts: {
    seedKey: string
    excludeTitleKeys: Set<string>
    excludePairKeys: Set<string>
    skippedArtists: Set<string>
  },
): Promise<BridgeTrack[]> {
  const seenPairs = new Set<string>([opts.seedKey, ...opts.excludePairKeys])
  const seenArtists = new Set<string>()
  const filtered: TrackRef[] = []

  for (const s of suggestions) {
    const cleanT = sanitizeTitle(s.title) || s.title
    const artistKey = norm(s.artist)
    const titleKey = norm(cleanT)
    const pairKey = normalizeKey(s.artist, cleanT)
    if (!artistKey || !titleKey) continue
    if (opts.skippedArtists.has(artistKey)) continue
    if (opts.excludeTitleKeys.has(titleKey) || seenPairs.has(pairKey)) continue
    if (seenArtists.has(artistKey)) continue
    seenPairs.add(pairKey)
    seenArtists.add(artistKey)
    filtered.push({ title: cleanT, artist: s.artist })
  }

  if (filtered.length === 0) return []

  const settled = await Promise.allSettled(
    filtered.slice(0, 8).map(async item => {
      const q = `${item.artist} ${item.title}`
      const targetArtist = norm(item.artist)
      const targetTitle = norm(item.title)
      // 1. Try Deezer first and VERIFY artist/title match so wrong-artist tracks (e.g. lullaby mismatches) never sneak in
      const dz = await fetchJson<DeezerList<DeezerTrack>>(
        `https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=3`,
        { timeoutMs: 2000 },
      )
      const bestDz = (dz?.data ?? []).find(d => {
        const dArtist = norm(d.artist?.name || '')
        const dTitle = norm(d.title || '')
        const artistMatch =
          dArtist && targetArtist && (dArtist.includes(targetArtist) || targetArtist.includes(dArtist))
        const titleMatch =
          dTitle && targetTitle && (dTitle.includes(targetTitle) || targetTitle.includes(dTitle))
        return Boolean(artistMatch && titleMatch)
      })
      if (bestDz && (bestDz.duration || 0) >= 25 && (bestDz.duration || 0) <= 720) {
        return { matched: true, track: toBridgeTrack(bestDz, 'ai', 'Sonic Vibe') }
      }

      // Reject unverified AI suggestions so hallucinated titles (e.g. fake tracks matching 60h loops) never enter queue
      return null
    }),
  )

  const matchedTracks: BridgeTrack[] = []
  for (const r of settled) {
    if (r.status === 'fulfilled' && r.value?.matched) {
      matchedTracks.push(r.value.track)
    }
  }

  return matchedTracks
}

async function runInvisibleAICurator(params: {
  seedTitle: string
  seedArtist: string
  durationSec?: number
  vibe: string
  recentHistory: TrackRef[]
  skippedTracks: TrackRef[]
  userTasteArtists: string[]
  userTasteTracks: TrackRef[]
  excludeTitleKeys: Set<string>
  excludePairKeys: Set<string>
  skippedArtists: Set<string>
  triggerReason: string
}): Promise<{ tracks: BridgeTrack[]; providerName: string } | null> {
  const seedKey = normalizeKey(params.seedArtist, params.seedTitle)
  const providers = getConfiguredAIProviders(seedKey)
  if (providers.length === 0) return null

  const userPrompt = JSON.stringify({
    trigger: params.triggerReason,
    vibe: params.vibe,
    nowPlaying: {
      title: params.seedTitle,
      artist: params.seedArtist,
      durationSec: params.durationSec || undefined,
    },
    youtubeMusicTopArtists: params.userTasteArtists.length > 0 ? params.userTasteArtists.slice(0, 8) : undefined,
    youtubeMusicLikedSamples: params.userTasteTracks.length > 0 ? params.userTasteTracks.slice(0, 6) : undefined,
    recentHistory: params.recentHistory.slice(-5),
    skippedTracks: params.skippedTracks.slice(-8),
    excludeTitles: [...params.excludeTitleKeys].slice(0, 18),
  })

  // Strict total AI time budget = 4.5s across fallback chain (protects Vercel 10s limit)
  const deadline = Date.now() + 4500
  let suggestions: TrackRef[] = []
  let winner = ''

  for (let i = 0; i < providers.length; i++) {
    const remaining = deadline - Date.now()
    if (remaining < 700) break
    const isLast = i === providers.length - 1
    const budget = isLast ? Math.min(4500, remaining) : Math.min(2600, remaining)
    const result = await callSingleAIProvider(providers[i], userPrompt, budget)
    if (result.length >= 3) {
      suggestions = result
      winner = providers[i].name
      break
    }
  }

  if (suggestions.length === 0) return null

  const enriched = await enrichAISuggestions(suggestions, {
    seedKey,
    excludeTitleKeys: params.excludeTitleKeys,
    excludePairKeys: params.excludePairKeys,
    skippedArtists: params.skippedArtists,
  })
  if (enriched.length === 0) return null
  return { tracks: enriched, providerName: winner }
}

function parseTrackRefList(input: unknown): TrackRef[] {
  if (Array.isArray(input)) {
    return input
      .map(item => {
        if (typeof item === 'string') return { title: '', artist: item.trim() }
        if (item && typeof item === 'object') {
          const obj = item as { title?: unknown; artist?: unknown }
          return {
            title: typeof obj.title === 'string' ? obj.title.trim() : '',
            artist: typeof obj.artist === 'string' ? obj.artist.trim() : '',
          }
        }
        return { title: '', artist: '' }
      })
      .filter(r => r.artist || r.title)
  }
  if (typeof input === 'string' && input.trim()) {
    return input
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .map(entry => {
        const [a, t] = entry.split('::')
        return t ? { artist: a.trim(), title: t.trim() } : { artist: a.trim(), title: '' }
      })
  }
  return []
}

function parseStringList(input: unknown): string[] {
  if (Array.isArray(input)) return input.map(v => String(v || '').trim()).filter(Boolean)
  if (typeof input === 'string' && input.trim()) {
    return input
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
  }
  return []
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  const body =
    req.method === 'POST' && req.body && typeof req.body === 'object'
      ? (req.body as Record<string, unknown>)
      : {}
  const q = (req.query || {}) as Record<string, unknown>

  // Lightweight modes: YouTube rotating-pool resolve/search + Deezer catalog fallback
  const mode = String(q.mode ?? body.mode ?? '').trim().toLowerCase()
  if (mode === 'yt-resolve') {
    const artist = String(q.artist ?? body.artist ?? '').trim()
    const title = String(q.title ?? body.title ?? '').trim()
    const duration = Number(q.duration ?? body.duration ?? 0) || 0
    const ids = await resolveYouTubeTrackServer(artist, title, duration)
    res.setHeader(
      'Cache-Control',
      ids.length > 0 ? 'public, s-maxage=86400, stale-while-revalidate=604800' : 'no-store',
    )
    return res.status(200).json({ ids })
  }

  if (mode === 'yt-search') {
    const query = String(q.q ?? body.q ?? '').trim()
    const tracks = await searchYouTubeCatalogServer(query)
    if (tracks === null) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(429).json({ tracks: [], quotaExhausted: true })
    }
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    return res.status(200).json({ tracks })
  }

  if (mode === 'search' || mode === 'featured') {
    const query =
      mode === 'featured'
        ? ['Daft Punk', 'Tame Impala', 'Nils Frahm', 'Frank Ocean'][Math.floor(Math.random() * 4)]
        : String(q.q ?? body.q ?? '').trim()
    if (!query) {
      return res.status(200).json({ tracks: [] })
    }
    const limit = Math.min(40, Math.max(1, Number(q.limit ?? 24) || 24))
    const dz = await fetchJson<DeezerList<DeezerTrack>>(
      `https://api.deezer.com/search/track?q=${encodeURIComponent(query)}&limit=${limit}`,
      { timeoutMs: 4000 },
    )
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400')
    return res.status(200).json({
      tracks: (dz?.data ?? []).map(t => toBridgeTrack(t, 'bridge', 'Catalog')),
    })
  }

  const rawArtist = String(body.artist ?? q.artist ?? '').trim()
  const rawTitle = String(body.title ?? q.title ?? '').trim()
  const vibe = String(body.vibe ?? q.vibe ?? 'all')
    .trim()
    .toLowerCase()
  const durationSec = Number(body.durationSec ?? q.durationSec ?? 0) || undefined
  const excludeList = parseStringList(body.excludeKeys ?? q.excludeKeys)
  const skippedTracks = parseTrackRefList(body.skippedTracks ?? q.skippedTracks ?? q.skip)
  const recentHistory = parseTrackRefList(body.recentHistory ?? q.recentHistory).slice(-5)
  const userTasteArtists = parseStringList(body.userTasteArtists ?? q.userTasteArtists).slice(0, 10)
  const userTasteTracks = parseTrackRefList(body.userTasteTracks ?? q.userTasteTracks).slice(0, 8)

  if (!rawArtist && !rawTitle) {
    return res.status(400).json({ tracks: [], reason: '', provider: 'none', aiUsed: false })
  }

  const isVibeRescue = skippedTracks.length >= 2
  const isNicheOrEdit = NICHE_CURATION_RE.test(rawTitle) || NICHE_CURATION_RE.test(rawArtist)
  const hasYouTubeTaste = userTasteArtists.length > 0 || userTasteTracks.length > 0
  const hasPersonalSignals = skippedTracks.length > 0 || recentHistory.length > 0 || hasYouTubeTaste

  // Never let Vercel CDN cache personalized Vibe Rescue / YouTube-Taste responses
  res.setHeader(
    'Cache-Control',
    hasPersonalSignals || isVibeRescue
      ? 'private, no-store'
      : 'public, s-maxage=3600, stale-while-revalidate=86400',
  )

  const excludeTitleKeys = new Set<string>(excludeList.map(norm).filter(Boolean))
  const excludePairKeys = new Set<string>()
  for (const h of recentHistory) {
    if (h.title) excludeTitleKeys.add(norm(h.title))
    if (h.artist && h.title) excludePairKeys.add(normalizeKey(h.artist, h.title))
  }
  const skippedArtists = new Set<string>(skippedTracks.map(s => norm(s.artist)).filter(Boolean))

  const primaryArtist = cleanArtist(rawArtist)
  const sanitizedTitle = sanitizeTitle(rawTitle)
  const baseTitleForLookup = sanitizedTitle.replace(/\s*[\[(][^)\]]*[\])]/g, '').trim()
  const seedTitleKey = norm(baseTitleForLookup || sanitizedTitle)
  const seedArtistKey = norm(primaryArtist)

  // Smart Trigger 2 (Vibe Rescue) & Trigger 3 (Niche/Edit): run AI curator IN PARALLEL.
  // Regular songs (e.g. upbeat pop-rock) rely on real human Community Playlists first so mood never drifts!
  const shouldPreTriggerAI = (isVibeRescue || isNicheOrEdit) && vibe !== 'artist'
  const aiPromise = shouldPreTriggerAI
    ? runInvisibleAICurator({
        seedTitle: sanitizedTitle || rawTitle,
        seedArtist: primaryArtist || rawArtist,
        durationSec,
        vibe,
        recentHistory,
        skippedTracks,
        userTasteArtists,
        userTasteTracks,
        excludeTitleKeys,
        excludePairKeys,
        skippedArtists,
        triggerReason: isVibeRescue ? 'vibe-rescue' : hasYouTubeTaste ? 'youtube-taste' : 'niche-edit',
      })
    : Promise.resolve(null)

  // Run Spotify-style Community Playlist Co-Occurrence + Deezer Anchor + ListenBrainz IN PARALLEL!
  const runCommunityPlaylists = vibe !== 'artist'
  const ytCommunityPromise =
    runCommunityPlaylists && isNicheOrEdit
      ? fetchYouTubeCommunityPlaylists(primaryArtist, sanitizedTitle, {
          seedTitleKey,
          excludeTitleKeys,
          excludePairKeys,
          skippedArtists,
        })
      : Promise.resolve<BridgeTrack[]>([])

  const [trackSearch, lbTracks, deezerCommunityTracks] = await Promise.all([
    primaryArtist && baseTitleForLookup
      ? fetchJson<DeezerList<DeezerTrack>>(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(`${primaryArtist} ${baseTitleForLookup}`)}&limit=5`,
          { timeoutMs: 2600 },
        )
      : Promise.resolve(null),
    (vibe === 'all' || vibe === 'discover') && !isVibeRescue
      ? fetchListenBrainzSeedMatches(primaryArtist, baseTitleForLookup)
      : Promise.resolve([]),
    runCommunityPlaylists
      ? fetchDeezerCommunityCoOccurrence(primaryArtist, baseTitleForLookup || sanitizedTitle, {
          seedTitleKey,
          seedArtistKey,
          excludeTitleKeys,
          excludePairKeys,
          skippedArtists,
        })
      : Promise.resolve<BridgeTrack[]>([]),
  ])

  let artistId: number | null = null
  let matchedArtistName = primaryArtist

  const bestTrack = trackSearch?.data?.[0]
  if (bestTrack?.artist?.id) {
    artistId = bestTrack.artist.id
    matchedArtistName = bestTrack.artist.name
  }

  if (!artistId && primaryArtist) {
    const artistSearch = await fetchJson<DeezerList<DeezerArtist>>(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(primaryArtist)}&limit=3`,
      { timeoutMs: 2500 },
    )
    if (artistSearch?.data?.[0]?.id) {
      artistId = artistSearch.data[0].id
      matchedArtistName = artistSearch.data[0].name
    }
  }

  let baseTracks: BridgeTrack[] = []
  let reason = `Radio Bridge · ${matchedArtistName || sanitizedTitle}`
  let baseProvider = 'deezer-radio'

  if (!artistId) {
    const fallbackSearch = await fetchJson<DeezerList<DeezerTrack>>(
      `https://api.deezer.com/search/track?q=${encodeURIComponent(`${sanitizedTitle} ${primaryArtist}`.trim())}&limit=16`,
      { timeoutMs: 2500 },
    )
    const list = fallbackSearch?.data ?? []
    if (list[0]?.artist?.id) {
      artistId = list[0].artist.id
      matchedArtistName = list[0].artist.name
    } else {
      baseTracks = [
        ...lbTracks.map(t => toBridgeTrack(t, 'bridge', 'ListenBrainz')),
        ...list.map(t => toBridgeTrack(t, 'bridge', 'Deezer')),
      ]
      baseProvider = lbTracks.length ? 'listenbrainz+deezer' : 'deezer-search'
    }
  }

  if (artistId) {
    const [radioRes, relatedRes, topRes] = await Promise.all([
      fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${artistId}/radio?limit=30`, { timeoutMs: 2600 }),
      fetchJson<DeezerList<DeezerArtist>>(`https://api.deezer.com/artist/${artistId}/related?limit=12`, { timeoutMs: 2600 }),
      vibe === 'artist'
        ? fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${artistId}/top?limit=20`, { timeoutMs: 2600 })
        : Promise.resolve(null),
    ])

    const radioTracks = radioRes?.data ?? []
    const relatedArtists = (relatedRes?.data ?? []).filter(a => !skippedArtists.has(norm(a.name)))
    const lbIds = new Set(lbTracks.map(t => t.id))
    let collected: DeezerTrack[] = []

    if (vibe === 'artist') {
      collected = [...(topRes?.data ?? []), ...radioTracks]
      reason = `More from ${matchedArtistName}`
    } else if (vibe === 'discover') {
      const pickedRelated = shuffle(relatedArtists).slice(0, 4)
      const relTops = await Promise.all(
        pickedRelated.map(a =>
          fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=5`, { timeoutMs: 2200 }),
        ),
      )
      collected.push(...lbTracks)
      for (const r of relTops) if (r?.data) collected.push(...r.data)
      collected.push(...radioTracks.filter(t => t.artist?.id !== artistId))
      const sampleNames = pickedRelated.slice(0, 2).map(a => a.name).join(', ')
      reason = lbTracks.length
        ? `ListenBrainz · ${matchedArtistName} & ${sampleNames || 'similar'}`
        : sampleNames
          ? `Discover · ${sampleNames} & similar`
          : `Discover · Similar to ${matchedArtistName}`
    } else if (vibe === 'chill' || vibe === 'upbeat') {
      const pickedRelated = shuffle(relatedArtists).slice(0, 3)
      const relTops = await Promise.all(
        pickedRelated.map(a =>
          fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=5`, { timeoutMs: 2200 }),
        ),
      )
      collected.push(...radioTracks)
      for (const r of relTops) if (r?.data) collected.push(...r.data)
      collected.sort((a, b) =>
        vibe === 'chill' ? (b.duration || 0) - (a.duration || 0) : (b.rank || 0) - (a.rank || 0),
      )
      collected = shuffle(collected.slice(0, Math.max(14, Math.ceil(collected.length * 0.65))))
      reason = `${vibe === 'chill' ? 'Chill' : 'Upbeat'} · ${matchedArtistName}`
    } else {
      const pickedRelated = shuffle(relatedArtists).slice(0, 3)
      const relTops = await Promise.all(
        pickedRelated.map(a =>
          fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=5`, { timeoutMs: 2200 }),
        ),
      )
      collected.push(...lbTracks, ...radioTracks)
      for (const r of relTops) if (r?.data) collected.push(...r.data)
      const sampleNames = relatedArtists.slice(0, 2).map(a => a.name).join(', ')
      reason = lbTracks.length
        ? `Track Bridge · ${matchedArtistName}${sampleNames ? `, ${sampleNames}` : ''}`
        : sampleNames
          ? `Radio Bridge · ${matchedArtistName}, ${sampleNames}`
          : `Radio Bridge · ${matchedArtistName}`
    }

    const seen = new Set<number>()
    const unique = collected.filter(t => {
      if (!t?.id || !t.title || seen.has(t.id)) return false
      const artistKey = norm(t.artist?.name || '')
      const titleKey = norm(t.title)
      if (artistKey && skippedArtists.has(artistKey)) return false
      if (excludeTitleKeys.has(titleKey) || excludePairKeys.has(normalizeKey(t.artist?.name || '', t.title))) return false
      seen.add(t.id)
      return true
    })

    const prioritized = shuffle(unique.filter(t => lbIds.has(t.id))).map(t => toBridgeTrack(t, 'bridge', 'ListenBrainz'))
    const rest = shuffle(unique.filter(t => !lbIds.has(t.id))).map(t => toBridgeTrack(t, 'bridge', 'Deezer Radio'))
    baseTracks = [...prioritized, ...rest]
    baseProvider = lbTracks.length ? 'listenbrainz+deezer' : 'deezer-radio'
  }

  // If Deezer community playlists were sparse (< 4) and YouTube community playlists haven't run yet, query YouTube community playlists!
  let ytCommunityTracks = await ytCommunityPromise
  if (runCommunityPlaylists && !isNicheOrEdit && deezerCommunityTracks.length < 4 && ytCommunityTracks.length === 0) {
    ytCommunityTracks = await fetchYouTubeCommunityPlaylists(primaryArtist, sanitizedTitle, {
      seedTitleKey,
      excludeTitleKeys,
      excludePairKeys,
      skippedArtists,
    })
  }

  const communityTracks = [...ytCommunityTracks, ...deezerCommunityTracks]

  // Await pre-triggered AI OR invoke Smart Trigger 1 (Fallback Tier 3: < 4 valid tracks total)
  let aiResult = await aiPromise
  if (!aiResult && !shouldPreTriggerAI && communityTracks.length + baseTracks.length < 4) {
    aiResult = await runInvisibleAICurator({
      seedTitle: sanitizedTitle || rawTitle,
      seedArtist: primaryArtist || rawArtist,
      durationSec,
      vibe,
      recentHistory,
      skippedTracks,
      userTasteArtists,
      userTasteTracks,
      excludeTitleKeys,
      excludePairKeys,
      skippedArtists,
      triggerReason: 'fallback-sparse',
    })
  }

  // Spotify-style interleaved blend: Community Co-Occurrence + Sonic Vibe AI + ListenBrainz/Deezer Radio
  const finalTracks: BridgeTrack[] = []
  const finalSeen = new Set<string>()
  const finalArtistCounts = new Map<string, number>()
  const pushUnique = (t: BridgeTrack) => {
    const key = normalizeKey(t.artist, t.title)
    if (finalSeen.has(key)) return
    const aKey = norm(t.artist)
    const maxA = vibe === 'artist' ? 8 : 2
    if (aKey && (finalArtistCounts.get(aKey) || 0) >= maxA) return
    finalSeen.add(key)
    if (aKey) finalArtistCounts.set(aKey, (finalArtistCounts.get(aKey) || 0) + 1)
    finalTracks.push(t)
  }

  const aiTracks = aiResult?.tracks ?? []
  if (isVibeRescue) {
    // Vibe Rescue: AI leads to immediately pivot away from skipped tracks
    const maxLen = Math.max(aiTracks.length, communityTracks.length)
    for (let i = 0; i < maxLen; i++) {
      if (aiTracks[i]) pushUnique(aiTracks[i])
      if (communityTracks[i]) pushUnique(communityTracks[i])
    }
  } else if (communityTracks.length >= 6) {
    // Strong human Community Co-Occurrence: lead with 6 real community tracks, then weave verified AI & more community
    for (const t of communityTracks.slice(0, 6)) pushUnique(t)
    const restComm = communityTracks.slice(6)
    const maxLen = Math.max(restComm.length, aiTracks.length)
    for (let i = 0; i < maxLen; i++) {
      if (aiTracks[i]) pushUnique(aiTracks[i])
      if (restComm[i]) pushUnique(restComm[i])
    }
  } else {
    const maxLen = Math.max(communityTracks.length, aiTracks.length)
    for (let i = 0; i < maxLen; i++) {
      if (communityTracks[i]) pushUnique(communityTracks[i])
      if (aiTracks[i]) pushUnique(aiTracks[i])
    }
  }
  for (const t of baseTracks) pushUnique(t)

  const usedCommunity = communityTracks.length > 0
  if (isVibeRescue && aiTracks.length > 0) {
    reason = 'Sonic Vibe · Retuned from your session'
  } else if (usedCommunity && aiTracks.length > 0) {
    reason = `Community Mix + Sonic Vibe · ${matchedArtistName || sanitizedTitle}`
  } else if (usedCommunity) {
    reason = `Community Playlists · ${matchedArtistName || sanitizedTitle}`
  } else if (aiTracks.length > 0) {
    reason = `Sonic Vibe · ${matchedArtistName || sanitizedTitle}`
  }

  const providerParts: string[] = []
  if (ytCommunityTracks.length) providerParts.push('yt-community')
  if (deezerCommunityTracks.length) providerParts.push('dz-community')
  if (aiResult) providerParts.push(`ai:${aiResult.providerName}`)
  providerParts.push(baseProvider)

  return res.status(200).json({
    tracks: finalTracks.slice(0, 20),
    reason,
    provider: providerParts.join('+'),
    aiUsed: Boolean(aiTracks.length),
    communityCount: communityTracks.length,
  })
}
