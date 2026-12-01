// Vercel Serverless Function: 100% Free, Zero-Key Hybrid Track-Level + Collaborative-Filtering Radio Engine
// Layer 1: MusicBrainz + ListenBrainz `similar-recordings` (true track-to-track human co-listening, zero API key!)
// Layer 2: Deezer Collaborative Artist Radio + Related Artists + mood ordering (zero API key!)
// Layer 3: Real-time skip-artist exclusion so quickly skipped (<15s) artists are dropped from upcoming queue.

interface DeezerArtist {
  id: number
  name: string
}

interface DeezerAlbum {
  cover_xl?: string
  cover_big?: string
  cover_medium?: string
}

interface DeezerTrack {
  id: number
  title: string
  duration: number
  bpm?: number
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

const hashHue = (str: string): number => {
  let h = 0
  for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h)
  return Math.abs(h) % 360
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json', ...headers } })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

function cleanQuery(raw: string): string {
  return raw
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*[\[(][^)\]]*[\])]/g, '')
    .replace(/\s*&\s*.*$/, '')
    .replace(/\s*(?:feat\.?|ft\.?)\s+.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function toSonicTrack(d: DeezerTrack) {
  const artist = d.artist?.name || 'Unknown Artist'
  return {
    id: `dz-${d.id}`,
    title: d.title,
    artist,
    duration: Math.round(d.duration || 0),
    hue: hashHue(`${d.id}${artist}`),
    version: 'original',
    src: d.preview || '',
    artwork: d.album?.cover_big || d.album?.cover_xl || d.album?.cover_medium || undefined,
    downloadAllowed: false,
  }
}

/**
 * Layer 1 (Zero Key): MusicBrainz recording MBID lookup -> ListenBrainz Labs `similar-recordings`
 * Returns genuine track-to-track human co-listening matches resolved to Deezer HD metadata.
 */
async function fetchListenBrainzSimilarTracks(artist: string, title: string): Promise<DeezerTrack[]> {
  if (!artist || !title) return []

  const mbQuery = `recording:"${title.replace(/"/g, '')}" AND artist:"${artist.replace(/"/g, '')}"`
  const mbUrl = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(mbQuery)}&limit=3&fmt=json`
  const mb = await fetchJson<{ recordings?: Array<{ id?: string }> }>(mbUrl, { 'User-Agent': MB_UA })
  const mbid = mb?.recordings?.[0]?.id
  if (!mbid) return []

  const lbUrl = `https://labs.api.listenbrainz.org/similar-recordings/json?recording_mbids=${encodeURIComponent(mbid)}&algorithm=${LB_ALGO}`
  const similar = await fetchJson<ListenBrainzSimilarRecording[]>(lbUrl)
  const items = (similar ?? []).filter(t => t.recording_name && t.artist_name)
  if (!items.length) return []

  const resolved = await Promise.all(
    shuffle(items.slice(0, 20))
      .slice(0, 8)
      .map(async item => {
        const q = `${item.artist_name} ${item.recording_name}`
        const dz = await fetchJson<DeezerList<DeezerTrack>>(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=1`,
        )
        return dz?.data?.[0] ?? null
      }),
  )
  return resolved.filter((t): t is DeezerTrack => Boolean(t))
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 's-maxage=180, stale-while-revalidate=600')

  const rawArtist = String(req.query?.artist || '').trim()
  const rawTitle = String(req.query?.title || '').trim()
  const vibe = String(req.query?.vibe || 'all').trim().toLowerCase()
  const skipRaw = String(req.query?.skip || '').trim()
  const skippedArtists = new Set(
    skipRaw
      .split(',')
      .map(s => norm(s))
      .filter(Boolean),
  )

  if (!rawArtist && !rawTitle) {
    return res.status(400).json({ tracks: [], reason: '' })
  }

  const primaryArtist = cleanQuery(rawArtist)
  const cleanTitle = rawTitle.replace(/\s*[\[(][^)\]]*[\])]/g, '').trim()

  // 1. Resolve exact seed track + artist ID on Deezer AND query ListenBrainz track-to-track similarity in parallel
  const [trackSearch, lfmTracks] = await Promise.all([
    primaryArtist && cleanTitle
      ? fetchJson<DeezerList<DeezerTrack>>(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(`${primaryArtist} ${cleanTitle}`)}&limit=5`,
        )
      : Promise.resolve(null),
    vibe === 'all' || vibe === 'discover'
      ? fetchListenBrainzSimilarTracks(primaryArtist, cleanTitle)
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
    )
    if (artistSearch?.data?.[0]?.id) {
      artistId = artistSearch.data[0].id
      matchedArtistName = artistSearch.data[0].name
    }
  }

  if (!artistId) {
    const fallbackSearch = await fetchJson<DeezerList<DeezerTrack>>(
      `https://api.deezer.com/search/track?q=${encodeURIComponent(`${cleanTitle} ${primaryArtist}`.trim())}&limit=25`,
    )
    const list = fallbackSearch?.data ?? []
    if (list[0]?.artist?.id) {
      artistId = list[0].artist.id
      matchedArtistName = list[0].artist.name
    } else {
      return res.status(200).json({
        tracks: [...lfmTracks, ...list].map(toSonicTrack),
        reason: `Radio · ${cleanTitle || primaryArtist}`,
      })
    }
  }

  // 2. Fetch Deezer Artist Radio + Related Artists (+ Top for 'artist' vibe) in parallel
  const [radioRes, relatedRes, topRes] = await Promise.all([
    fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${artistId}/radio?limit=40`),
    fetchJson<DeezerList<DeezerArtist>>(`https://api.deezer.com/artist/${artistId}/related?limit=16`),
    vibe === 'artist'
      ? fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${artistId}/top?limit=25`)
      : Promise.resolve(null),
  ])

  const radioTracks = radioRes?.data ?? []
  const relatedArtists = (relatedRes?.data ?? []).filter(a => !skippedArtists.has(norm(a.name)))

  let collected: DeezerTrack[] = []
  let reason = `Radio · ${matchedArtistName}`

  if (vibe === 'artist') {
    collected = [...(topRes?.data ?? []), ...radioTracks]
    reason = `More from ${matchedArtistName}`
  } else if (vibe === 'discover') {
    const pickedRelated = shuffle(relatedArtists).slice(0, 5)
    const relTops = await Promise.all(
      pickedRelated.map(a =>
        fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=6`),
      ),
    )
    collected.push(...lfmTracks)
    for (const r of relTops) {
      if (r?.data) collected.push(...r.data)
    }
    collected.push(...radioTracks.filter(t => t.artist?.id !== artistId))
    const sampleNames = pickedRelated.slice(0, 2).map(a => a.name).join(', ')
    reason = lfmTracks.length
      ? `Track Match · ${matchedArtistName} & ${sampleNames || 'similar'}`
      : sampleNames
        ? `Discover · ${sampleNames} & similar`
        : `Discover · Similar to ${matchedArtistName}`
  } else if (vibe === 'chill' || vibe === 'upbeat') {
    // Keep strictly inside the artist's sonic neighborhood, ordered by mellow vs energetic duration/rank cues
    const pickedRelated = shuffle(relatedArtists).slice(0, 4)
    const relTops = await Promise.all(
      pickedRelated.map(a =>
        fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=5`),
      ),
    )
    collected.push(...radioTracks)
    for (const r of relTops) {
      if (r?.data) collected.push(...r.data)
    }
    // Softly bias chill toward longer/slower cuts and upbeat toward punchier higher-rank tracks
    collected.sort((a, b) =>
      vibe === 'chill' ? (b.duration || 0) - (a.duration || 0) : (b.rank || 0) - (a.rank || 0),
    )
    const topHalf = shuffle(collected.slice(0, Math.max(16, Math.ceil(collected.length * 0.65))))
    collected = topHalf
    reason = `${vibe === 'chill' ? 'Chill' : 'Upbeat'} · ${matchedArtistName} neighborhood`
  } else {
    // 'all': Prioritize track-level Last.fm matches first (if available), blended with Deezer Radio + 3 related artists
    const pickedRelated = shuffle(relatedArtists).slice(0, 3)
    const relTops = await Promise.all(
      pickedRelated.map(a =>
        fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=6`),
      ),
    )
    collected.push(...lfmTracks, ...radioTracks)
    for (const r of relTops) {
      if (r?.data) collected.push(...r.data)
    }
    const sampleNames = relatedArtists.slice(0, 2).map(a => a.name).join(', ')
    reason = lfmTracks.length
      ? `Track Radio · ${matchedArtistName}${sampleNames ? `, ${sampleNames}` : ''}`
      : sampleNames
        ? `Radio · ${matchedArtistName}, ${sampleNames}`
        : `Radio · ${matchedArtistName}`
  }

  // Deduplicate by Deezer track ID & exclude session-skipped artists
  const seen = new Set<number>()
  const unique = collected.filter(t => {
    if (!t?.id || !t.title || seen.has(t.id)) return false
    if (t.artist?.name && skippedArtists.has(norm(t.artist.name))) return false
    seen.add(t.id)
    return true
  })

  // Keep Last.fm exact track-level matches lightly prioritized near the front while shuffling the rest
  const lfmIds = new Set(lfmTracks.map(t => t.id))
  const prioritized = shuffle(unique.filter(t => lfmIds.has(t.id)))
  const rest = shuffle(unique.filter(t => !lfmIds.has(t.id)))

  return res.status(200).json({
    tracks: [...prioritized, ...rest].map(toSonicTrack),
    reason,
  })
}
