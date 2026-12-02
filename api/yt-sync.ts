import crypto from 'node:crypto'
import {
  decryptJson,
  encryptJson,
  ensureFreshAccessToken,
  readSession,
  verifySameOriginPost,
} from './_authCrypto.js'

const PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{2,64}$/
const MAX_CLOUD_BYTES = 96 * 1024 // 96 KB cap per user
const CLOUD_TTL_SEC = 60 * 60 * 24 * 90 // 90 days

function getRedisConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim().replace(/\/+$/, '')
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim()
  if (!url || !token) return null
  return { url, token }
}

function userRedisKey(sub: string): string {
  const hash = crypto.createHash('sha256').update(sub).digest('hex').slice(0, 32)
  return `sonic:u:${hash}:state`
}

async function redisGet(key: string): Promise<string | null> {
  const cfg = getRedisConfig()
  if (!cfg) return null
  const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${cfg.token}` },
  })
  if (!res.ok) return null
  const data = (await res.json()) as { result?: string | null }
  return typeof data.result === 'string' ? data.result : null
}

async function redisSetEx(key: string, value: string, ttlSec: number): Promise<boolean> {
  const cfg = getRedisConfig()
  if (!cfg) return false
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(['SET', key, value, 'EX', ttlSec]),
  })
  return res.ok
}

const hashHue = (str: string): number => {
  let h = 0
  for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h)
  return Math.abs(h) % 360
}

function parseIsoDuration(iso?: string): number {
  if (!iso) return 0
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0)
}

function cleanChannel(raw: string): string {
  return raw.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim() || 'YouTube Music'
}

function detectVersion(title: string): 'original' | 'remix' | 'sped-up' | 'slowed' | 'live' | 'instrumental' {
  const t = title.toLowerCase()
  if (/slowed|reverb/.test(t)) return 'slowed'
  if (/sped\s*up|speed\s*up|nightcore/.test(t)) return 'sped-up'
  if (/remix|edit|flip|bootleg|mashup/.test(t)) return 'remix'
  if (/instrumental/.test(t)) return 'instrumental'
  if (/\blive\b/.test(t)) return 'live'
  return 'original'
}

function splitArtistTitle(rawTitle: string, channelTitle: string): { title: string; artist: string } {
  const cleanedChannel = cleanChannel(channelTitle)
  const sep = rawTitle.match(/\s[-–—]\s/)
  if (sep && sep.index !== undefined && sep.index > 1 && sep.index < 45) {
    const left = rawTitle.slice(0, sep.index).trim()
    const right = rawTitle.slice(sep.index + sep[0].length).trim()
    if (left && right) return { artist: left, title: right }
  }
  return { artist: cleanedChannel, title: rawTitle.trim() }
}

async function ytFetch<T>(url: string, accessToken: string): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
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

interface YTVideoItem {
  id: string
  snippet?: {
    title?: string
    channelTitle?: string
    categoryId?: string
    thumbnails?: { medium?: { url: string }; high?: { url: string }; default?: { url: string } }
  }
  contentDetails?: { duration?: string }
}

interface YTPlaylistItem {
  id: string
  snippet?: {
    title?: string
    channelTitle?: string
    thumbnails?: { medium?: { url: string }; high?: { url: string } }
  }
  contentDetails?: { itemCount?: number }
}

interface YTPlaylistTrackItem {
  snippet?: {
    title?: string
    videoOwnerChannelTitle?: string
    channelTitle?: string
    resourceId?: { videoId?: string }
    thumbnails?: { medium?: { url: string }; high?: { url: string } }
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')

  const rawSession = readSession(req)
  if (!rawSession) {
    return res.status(401).json({ error: 'Not signed in' })
  }

  const kind = String(req.query?.kind || 'library').trim().toLowerCase()

  // 0. Cross-Device Encrypted Queue & Taste Memory Sync (Upstash Redis / Vercel KV)
  if (kind === 'cloud-state') {
    const cfg = getRedisConfig()
    if (!cfg) {
      return res.status(200).json({ enabled: false, state: null })
    }
    if (!rawSession.sub) {
      return res.status(401).json({ error: 'Missing user identity' })
    }
    const key = userRedisKey(rawSession.sub)

    if (req.method === 'GET') {
      const cipher = await redisGet(key)
      const state = cipher ? decryptJson<Record<string, unknown>>(cipher) : null
      return res.status(200).json({ enabled: true, state })
    }

    if (req.method === 'POST') {
      if (!verifySameOriginPost(req)) {
        return res.status(403).json({ error: 'Forbidden' })
      }
      const payload = req.body && typeof req.body === 'object' ? req.body : null
      if (!payload) {
        return res.status(400).json({ error: 'Invalid payload' })
      }
      const serialized = JSON.stringify(payload)
      if (Buffer.byteLength(serialized, 'utf8') > MAX_CLOUD_BYTES) {
        return res.status(413).json({ error: 'Payload too large' })
      }
      const encrypted = encryptJson(payload)
      const ok = await redisSetEx(key, encrypted, CLOUD_TTL_SEC)
      if (!ok) {
        return res.status(502).json({ error: 'Cloud store error' })
      }
      return res.status(200).json({ enabled: true, ok: true, savedAt: Date.now() })
    }

    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await ensureFreshAccessToken(req, res, rawSession)
  if (!session) {
    return res.status(401).json({ error: 'Session expired' })
  }

  // 1. Sync user's YouTube Liked Music + Playlists + build Taste Seeds
  if (kind === 'library') {
    const [likedRes, plRes] = await Promise.all([
      ytFetch<{ items?: YTVideoItem[] }>(
        'https://www.googleapis.com/youtube/v3/videos?myRating=like&part=snippet,contentDetails&maxResults=45',
        session.accessToken,
      ),
      ytFetch<{ items?: YTPlaylistItem[] }>(
        'https://www.googleapis.com/youtube/v3/playlists?mine=true&part=snippet,contentDetails&maxResults=25',
        session.accessToken,
      ),
    ])

    const rawLiked = likedRes?.items ?? []
    // Keep Music category (id "10"), Topic/VEVO channels, or music-duration tracks with Artist - Title pattern
    const musicLiked = rawLiked.filter(v => {
      const cat = v.snippet?.categoryId
      const ch = v.snippet?.channelTitle || ''
      const title = v.snippet?.title || ''
      const dur = parseIsoDuration(v.contentDetails?.duration)
      if (dur > 900) return false // skip >15min podcasts/vlogs
      if (cat === '10') return true
      if (/-\s*Topic$|VEVO$/i.test(ch)) return true
      if (/\s[-–—]\s/.test(title) && dur >= 45 && dur <= 600) return true
      return false
    })

    const likedTracks = musicLiked.slice(0, 35).map(v => {
      const rawTitle = v.snippet?.title || 'Untitled'
      const rawChannel = v.snippet?.channelTitle || ''
      const { artist, title } = splitArtistTitle(rawTitle, rawChannel)
      const thumb = v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url
      const artwork = v.snippet?.thumbnails?.high?.url || thumb
      return {
        id: `yt-${v.id}`,
        youtubeId: v.id,
        title,
        artist,
        duration: parseIsoDuration(v.contentDetails?.duration),
        hue: hashHue(`${v.id}${artist}`),
        version: detectVersion(title),
        src: '',
        thumb,
        artwork,
        downloadAllowed: false,
        source: 'youtube' as const,
        sourceLabel: 'YouTube Music',
      }
    })

    // Compute top artists from real YouTube Music likes for Sonic Vibe curation
    const artistFreq = new Map<string, number>()
    for (const t of likedTracks) {
      const a = t.artist.trim()
      if (!a || a === 'YouTube Music') continue
      artistFreq.set(a, (artistFreq.get(a) || 0) + 1)
    }
    const topArtists = [...artistFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([a]) => a)

    const playlists = (plRes?.items ?? [])
      .filter(p => (p.contentDetails?.itemCount ?? 0) > 0)
      .map(p => ({
        id: p.id,
        name: p.snippet?.title || 'Untitled Playlist',
        itemCount: p.contentDetails?.itemCount ?? 0,
        artwork: p.snippet?.thumbnails?.high?.url || p.snippet?.thumbnails?.medium?.url || undefined,
      }))

    return res.status(200).json({
      likedTracks,
      playlists,
      topArtists,
      syncedAt: Date.now(),
    })
  }

  // 2. Load tracks from a specific YouTube Music playlist (with exact youtubeId & real durations!)
  if (kind === 'playlist') {
    const playlistId = String(req.query?.playlistId || '').trim()
    if (!PLAYLIST_ID_RE.test(playlistId)) {
      return res.status(400).json({ error: 'Invalid playlistId' })
    }

    const itemsRes = await ytFetch<{ items?: YTPlaylistTrackItem[] }>(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(playlistId)}`,
      session.accessToken,
    )
    const items = (itemsRes?.items ?? []).filter(
      it => it.snippet?.resourceId?.videoId && it.snippet?.title !== 'Deleted video' && it.snippet?.title !== 'Private video',
    )

    const ids = items.map(it => it.snippet!.resourceId!.videoId!).slice(0, 50)
    const durMap = new Map<string, number>()
    if (ids.length > 0) {
      const details = await ytFetch<{ items?: YTVideoItem[] }>(
        `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(ids.join(','))}`,
        session.accessToken,
      )
      for (const v of details?.items ?? []) {
        durMap.set(v.id, parseIsoDuration(v.contentDetails?.duration))
      }
    }

    const tracks = items.map(it => {
      const vid = it.snippet!.resourceId!.videoId!
      const rawTitle = it.snippet?.title || 'Untitled'
      const ch = it.snippet?.videoOwnerChannelTitle || it.snippet?.channelTitle || ''
      const { artist, title } = splitArtistTitle(rawTitle, ch)
      const thumb = it.snippet?.thumbnails?.medium?.url
      const artwork = it.snippet?.thumbnails?.high?.url || thumb
      return {
        id: `yt-${vid}`,
        youtubeId: vid,
        title,
        artist,
        duration: durMap.get(vid) || 0,
        hue: hashHue(`${vid}${artist}`),
        version: detectVersion(title),
        src: '',
        thumb,
        artwork,
        downloadAllowed: false,
        source: 'youtube' as const,
        sourceLabel: 'YouTube Music',
      }
    })

    return res.status(200).json({ tracks })
  }

  return res.status(400).json({ error: 'Invalid sync kind' })
}
