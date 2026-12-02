// Vercel Serverless Function: Cross-Platform Queue Bridge (`/api/yt-bridge`)
// Priority 1: Single MusicBrainz seed lookup (strict 2.5s timeout + proper User-Agent) -> ListenBrainz `similar-recordings`
// Priority 2: Fast fallback to Deezer Public API (`/search` -> `/artist/{id}/radio` + `/related`)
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

interface DeezerList<T> {
  data?: T[]
}

interface ListenBrainzSimilarRecording {
  recording_name?: string
  artist_name?: string
  score?: number
}

const LB_ALGO = 'session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30'
const MB_UA = 'SonicMusic/2.0 (https://sonic-music-one.vercel.app)'

const NICHE_VERSION_RE = /\b(slowed|reverb|sped\s*up|speed\s*up|nightcore|remix|instrumental|8d|bass\s*boosted)\b/i

const hashHue = (str: string): number => {
  let h = 0
  for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h)
  return Math.abs(h) % 360
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

function detectVersion(title: string): 'original' | 'remix' | 'sped-up' | 'slowed' | 'live' | 'instrumental' {
  const t = title.toLowerCase()
  if (/slowed|reverb/.test(t)) return 'slowed'
  if (/sped\s*up|speed\s*up|nightcore/.test(t)) return 'sped-up'
  if (/remix|edit|flip|bootleg/.test(t)) return 'remix'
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
    .replace(/[\[(]([^)\]]*)[\])]/g, (full, inner: string) =>
      NICHE_VERSION_RE.test(inner) ? full : '',
    )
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
  opts: { headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 4500)
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', ...opts.headers },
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

function toBridgeTrack(d: DeezerTrack, sourceLabel: string) {
  const artist = d.artist?.name || 'Unknown Artist'
  const title = sanitizeTitle(d.title) || d.title
  return {
    id: `dz-${d.id}`,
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
    source: 'bridge',
    sourceLabel,
  }
}

/**
 * Priority 1: At most ONE MusicBrainz seed lookup (2.5s timeout + proper User-Agent)
 * followed by ListenBrainz `similar-recordings`. Immediately returns [] on miss/timeout
 * or for slowed/reverb/sped-up edits so Deezer Radio takes over with zero delay.
 */
async function fetchListenBrainzSeedMatches(artist: string, title: string): Promise<DeezerTrack[]> {
  if (!artist || !title || NICHE_VERSION_RE.test(title)) return []

  const mbQuery = `recording:"${title.replace(/"/g, '')}" AND artist:"${artist.replace(/"/g, '')}"`
  const mbUrl = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(mbQuery)}&limit=1&fmt=json`

  // Strictly 1 MusicBrainz request per invocation, capped at 2.5s to prevent Vercel timeouts & rate-limits
  const mb = await fetchJson<{ recordings?: Array<{ id?: string }> }>(mbUrl, {
    headers: { 'User-Agent': MB_UA },
    timeoutMs: 2500,
  })
  const mbid = mb?.recordings?.[0]?.id
  if (!mbid) return []

  const lbUrl = `https://labs.api.listenbrainz.org/similar-recordings/json?recording_mbids=${encodeURIComponent(mbid)}&algorithm=${LB_ALGO}`
  const similar = await fetchJson<ListenBrainzSimilarRecording[]>(lbUrl, { timeoutMs: 2800 })
  const items = (similar ?? []).filter(t => t.recording_name && t.artist_name)
  if (!items.length) return []

  const resolved = await Promise.all(
    shuffle(items.slice(0, 18))
      .slice(0, 6)
      .map(async item => {
        const q = `${item.artist_name} ${item.recording_name}`
        const dz = await fetchJson<DeezerList<DeezerTrack>>(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=1`,
          { timeoutMs: 3000 },
        )
        return dz?.data?.[0] ?? null
      }),
  )
  return resolved.filter((t): t is DeezerTrack => Boolean(t))
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')

  const rawArtist = String(req.query?.artist || '').trim()
  const rawTitle = String(req.query?.title || '').trim()
  const vibe = String(req.query?.vibe || 'all').trim().toLowerCase()
  const excludeRaw = String(req.query?.excludeKeys || '').trim()
  const skipRaw = String(req.query?.skippedTracks || req.query?.skip || '').trim()

  if (!rawArtist && !rawTitle) {
    return res.status(400).json({ tracks: [], reason: '', provider: 'none' })
  }

  const excludeKeys = new Set(
    excludeRaw
      .split(',')
      .map(s => norm(s))
      .filter(Boolean),
  )
  const skippedArtists = new Set(
    skipRaw
      .split(',')
      .map(s => norm(s))
      .filter(Boolean),
  )

  const primaryArtist = cleanArtist(rawArtist)
  const sanitizedTitle = sanitizeTitle(rawTitle)
  const baseTitleForLookup = sanitizedTitle.replace(/\s*[\[(][^)\]]*[\])]/g, '').trim()

  // Run Deezer anchor lookup AND (at most 1) MusicBrainz/ListenBrainz lookup in parallel
  const [trackSearch, lbTracks] = await Promise.all([
    primaryArtist && baseTitleForLookup
      ? fetchJson<DeezerList<DeezerTrack>>(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(`${primaryArtist} ${baseTitleForLookup}`)}&limit=5`,
          { timeoutMs: 3500 },
        )
      : Promise.resolve(null),
    vibe === 'all' || vibe === 'discover'
      ? fetchListenBrainzSeedMatches(primaryArtist, baseTitleForLookup)
      : Promise.resolve([]),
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
      { timeoutMs: 3500 },
    )
    if (artistSearch?.data?.[0]?.id) {
      artistId = artistSearch.data[0].id
      matchedArtistName = artistSearch.data[0].name
    }
  }

  if (!artistId) {
    // Niche fallback: search by sanitized title (keeps slowed/reverb/remix cues)
    const fallbackSearch = await fetchJson<DeezerList<DeezerTrack>>(
      `https://api.deezer.com/search/track?q=${encodeURIComponent(`${sanitizedTitle} ${primaryArtist}`.trim())}&limit=20`,
      { timeoutMs: 3500 },
    )
    const list = fallbackSearch?.data ?? []
    if (list[0]?.artist?.id) {
      artistId = list[0].artist.id
      matchedArtistName = list[0].artist.name
    } else {
      const merged = [...lbTracks.map(t => toBridgeTrack(t, 'ListenBrainz')), ...list.map(t => toBridgeTrack(t, 'Deezer'))]
      return res.status(200).json({
        tracks: merged.slice(0, 14),
        reason: `Bridge · ${sanitizedTitle || primaryArtist}`,
        provider: lbTracks.length ? 'listenbrainz+deezer' : 'deezer-search',
      })
    }
  }

  // Priority 2: Deezer Collaborative Artist Radio + Related Artists
  const [radioRes, relatedRes, topRes] = await Promise.all([
    fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${artistId}/radio?limit=35`, { timeoutMs: 3500 }),
    fetchJson<DeezerList<DeezerArtist>>(`https://api.deezer.com/artist/${artistId}/related?limit=14`, { timeoutMs: 3500 }),
    vibe === 'artist'
      ? fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${artistId}/top?limit=20`, { timeoutMs: 3500 })
      : Promise.resolve(null),
  ])

  const radioTracks = radioRes?.data ?? []
  const relatedArtists = (relatedRes?.data ?? []).filter(a => !skippedArtists.has(norm(a.name)))

  const lbIds = new Set(lbTracks.map(t => t.id))
  let collected: DeezerTrack[] = []
  let reason = `Radio · ${matchedArtistName}`

  if (vibe === 'artist') {
    collected = [...(topRes?.data ?? []), ...radioTracks]
    reason = `More from ${matchedArtistName}`
  } else if (vibe === 'discover') {
    const pickedRelated = shuffle(relatedArtists).slice(0, 4)
    const relTops = await Promise.all(
      pickedRelated.map(a =>
        fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=5`, { timeoutMs: 3000 }),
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
        fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=5`, { timeoutMs: 3000 }),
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
        fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=5`, { timeoutMs: 3000 }),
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

  // Deduplicate + filter out excludeKeys & skippedArtists
  const seen = new Set<number>()
  const unique = collected.filter(t => {
    if (!t?.id || !t.title || seen.has(t.id)) return false
    const artistKey = norm(t.artist?.name || '')
    const titleKey = norm(t.title)
    if (artistKey && skippedArtists.has(artistKey)) return false
    if (excludeKeys.has(titleKey) || excludeKeys.has(`${artistKey}${titleKey}`)) return false
    seen.add(t.id)
    return true
  })

  const prioritized = shuffle(unique.filter(t => lbIds.has(t.id))).map(t => toBridgeTrack(t, 'ListenBrainz'))
  const rest = shuffle(unique.filter(t => !lbIds.has(t.id))).map(t => toBridgeTrack(t, 'Deezer Radio'))

  return res.status(200).json({
    tracks: [...prioritized, ...rest].slice(0, 18),
    reason,
    provider: lbTracks.length ? 'listenbrainz+deezer' : 'deezer-radio',
  })
}
