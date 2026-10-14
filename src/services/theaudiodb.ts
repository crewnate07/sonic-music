// TheAudioDB API service - High-res artwork and metadata
// Docs: https://theaudiodb.com/free_music_api
// Free test key: 2

const API_KEY = '2' // Free test key, no signup needed
const API_BASE = `https://www.theaudiodb.com/api/v1/json/${API_KEY}`

interface AudioDBArtist {
  idArtist: string
  strArtist: string
  strArtistThumb?: string | null
  strArtistLogo?: string | null
  strArtistFanart?: string | null
  strArtistBanner?: string | null
  strBiographyEN?: string | null
  strGenre?: string
}

interface AudioDBAlbum {
  idAlbum: string
  strAlbum: string
  strArtist: string
  strAlbumThumb?: string | null
  strAlbumThumbHQ?: string | null
  strAlbumCDart?: string | null
  intYearReleased?: string
}

interface AudioDBTrack {
  idTrack: string
  strTrack: string
  strArtist: string
  strAlbum?: string
  strTrackThumb?: string | null
  strMusicVid?: string | null
  intDuration?: string
}

export interface EnrichedMetadata {
  artistThumb?: string // High-res artist photo
  artistLogo?: string // Artist logo/wordmark
  artistFanart?: string // HD fanart background
  artistBanner?: string // Artist banner
  artistBio?: string
  albumArt?: string // HD album cover
  albumArtHQ?: string // Even higher quality
}

async function fetchAudioDB<T>(endpoint: string): Promise<T | null> {
  try {
    const url = `${API_BASE}${endpoint}`
    console.log('[TheAudioDB] Fetching:', url)
    
    const res = await fetch(url)
    if (!res.ok) return null
    
    const data = await res.json()
    return data
  } catch (error) {
    console.error('[TheAudioDB] Error:', error)
    return null
  }
}

// Get enriched metadata for artist name
export async function getArtistMetadata(artistName: string): Promise<EnrichedMetadata | null> {
  const data = await fetchAudioDB<{ artists?: AudioDBArtist[] | null }>(
    `/search.php?s=${encodeURIComponent(artistName)}`
  )
  
  if (!data?.artists?.[0]) return null
  
  const artist = data.artists[0]
  console.log('[TheAudioDB] Artist found:', artist.strArtist)
  
  return {
    artistThumb: artist.strArtistThumb || undefined,
    artistLogo: artist.strArtistLogo || undefined,
    artistFanart: artist.strArtistFanart || undefined,
    artistBanner: artist.strArtistBanner || undefined,
    artistBio: artist.strBiographyEN || undefined,
  }
}

// Get album artwork for artist+album
export async function getAlbumArtwork(artistName: string, albumName?: string): Promise<EnrichedMetadata | null> {
  const data = await fetchAudioDB<{ album?: AudioDBAlbum[] | null }>(
    `/searchalbum.php?s=${encodeURIComponent(artistName)}`
  )
  
  if (!data?.album) return null
  
  // Find matching album or use first one
  let album = data.album[0]
  if (albumName) {
    const match = data.album.find(a => 
      a.strAlbum.toLowerCase().includes(albumName.toLowerCase())
    )
    if (match) album = match
  }
  
  if (!album) return null
  
  console.log('[TheAudioDB] Album found:', album.strAlbum)
  
  return {
    albumArt: album.strAlbumThumb || undefined,
    albumArtHQ: album.strAlbumThumbHQ || album.strAlbumThumb || undefined,
  }
}

// Batch enrich: get artist + album metadata
export async function enrichTrackMetadata(
  artistName: string,
  albumName?: string
): Promise<EnrichedMetadata> {
  const [artistData, albumData] = await Promise.all([
    getArtistMetadata(artistName),
    albumName ? getAlbumArtwork(artistName, albumName) : null,
  ])
  
  return {
    ...artistData,
    ...albumData,
  }
}
