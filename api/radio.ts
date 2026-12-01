// Vercel Serverless Function: Real Collaborative-Filtering Radio & Similar Artists via Deezer Public API
// Zero API key, zero quota limits, solves underground/niche genres (e.g. Cult Member, breakcore, dreamcore, stress relief)
// with ZERO YouTube uploader spam-tag hallucination!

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
  preview?: string
  artist?: DeezerArtist
  album?: DeezerAlbum
}

interface DeezerList<T> {
  data?: T[]
}

const hashHue = (str: string): number => {
  let h = 0
  for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h)
  return Math.abs(h) % 360
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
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
    .replace(/\s*&\s*.*$/, '') // primary artist first ("Cult Member & Mia Martina" -> "Cult Member")
    .replace(/\s*(?:feat\.?|ft\.?)\s+.*$/i, '')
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

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600')

  const rawArtist = String(req.query?.artist || '').trim()
  const rawTitle = String(req.query?.title || '').trim()
  const vibe = String(req.query?.vibe || 'all').trim().toLowerCase()

  if (!rawArtist && !rawTitle) {
    return res.status(400).json({ tracks: [], reason: '' })
  }

  const primaryArtist = cleanQuery(rawArtist)
  const cleanTitle = rawTitle.replace(/\s*[\[(][^)\]]*[\])]/g, '').trim()

  // 1. Resolve Deezer artist ID (try exact track match first, then artist search)
  let artistId: number | null = null
  let matchedArtistName = primaryArtist

  if (primaryArtist && cleanTitle) {
    const trackSearch = await fetchJson<DeezerList<DeezerTrack>>(
      `https://api.deezer.com/search/track?q=${encodeURIComponent(`${primaryArtist} ${cleanTitle}`)}&limit=5`,
    )
    const best = trackSearch?.data?.[0]
    if (best?.artist?.id) {
      artistId = best.artist.id
      matchedArtistName = best.artist.name
    }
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

  // Fallback for mood/generic queries like "stress relief" where no single artist matches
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
        tracks: list.map(toSonicTrack),
        reason: `Radio · ${cleanTitle || primaryArtist}`,
      })
    }
  }

  // 2. Fetch Deezer's real Collaborative Filtering Radio + Related Artists in parallel!
  const [radioRes, relatedRes, topRes] = await Promise.all([
    fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${artistId}/radio?limit=40`),
    fetchJson<DeezerList<DeezerArtist>>(`https://api.deezer.com/artist/${artistId}/related?limit=12`),
    vibe === 'artist'
      ? fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${artistId}/top?limit=25`)
      : Promise.resolve(null),
  ])

  const radioTracks = radioRes?.data ?? []
  const relatedArtists = relatedRes?.data ?? []

  let collected: DeezerTrack[] = []
  let reason = `Radio · ${matchedArtistName}`

  if (vibe === 'artist') {
    collected = [...(topRes?.data ?? []), ...radioTracks]
    reason = `More from ${matchedArtistName}`
  } else if (vibe === 'discover') {
    // Pull top tracks from 5 genuinely similar artists via collaborative filtering
    const pickedRelated = shuffle(relatedArtists).slice(0, 5)
    const relTops = await Promise.all(
      pickedRelated.map(a =>
        fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=6`),
      ),
    )
    for (const r of relTops) {
      if (r?.data) collected.push(...r.data)
    }
    collected.push(...radioTracks.filter(t => t.artist?.id !== artistId))
    const sampleNames = pickedRelated.slice(0, 2).map(a => a.name).join(', ')
    reason = sampleNames ? `Discover · ${sampleNames} & similar` : `Discover · Similar to ${matchedArtistName}`
  } else {
    // 'all' (and base for chill/upbeat): Deezer Artist Radio + tracks from 3 random related artists for true ∞ depth
    const pickedRelated = shuffle(relatedArtists).slice(0, 3)
    const relTops = await Promise.all(
      pickedRelated.map(a =>
        fetchJson<DeezerList<DeezerTrack>>(`https://api.deezer.com/artist/${a.id}/top?limit=6`),
      ),
    )
    collected.push(...radioTracks)
    for (const r of relTops) {
      if (r?.data) collected.push(...r.data)
    }
    const sampleNames = relatedArtists.slice(0, 2).map(a => a.name).join(', ')
    reason = sampleNames ? `Radio · ${matchedArtistName}, ${sampleNames}` : `Radio · ${matchedArtistName}`
  }

  // Deduplicate by Deezer track ID
  const seen = new Set<number>()
  const unique = collected.filter(t => {
    if (!t?.id || !t.title || seen.has(t.id)) return false
    seen.add(t.id)
    return true
  })

  return res.status(200).json({
    tracks: shuffle(unique).map(toSonicTrack),
    reason,
  })
}
