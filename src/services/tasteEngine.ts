import { provider } from './catalogProvider'
import type { Track } from '../types'

/**
 * Sonic Client-Side Taste & Genre Engine
 * Analyzes recent listening history + liked songs to infer the user's active genres,
 * artists, and sonic neighbors — powering both Home recommendations (multi-artist!)
 * and session-aware YouTube Music-style Smart Radio / Up Next.
 */

export interface TasteProfile {
  topArtists: string[]
  topGenres: string[]
  relatedArtists: string[]
  label: string
  hasHistory: boolean
}

export interface MixCard {
  id: string
  title: string
  subtitle: string
  vibe: 'all' | 'artist' | 'discover' | 'chill' | 'upbeat'
  seedQuery: string
  tracks: Track[]
}

/** Strips YouTube / streaming noise so "TheWeekndVEVO" or "Radiohead - Topic" matches cleanly. */
export function cleanArtistName(raw: string): string {
  return raw
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*\(feat\.?[^)]*\)/gi, '')
    .replace(/\s*feat\.?.*$/i, '')
    .replace(/\s*ft\.?.*$/i, '')
    .replace(/\s*[\[(][^)\]]*[\])]/g, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2') // "TheWeeknd" -> "The Weeknd"
    .replace(/\s+/g, ' ')
    .trim()
}

export function cleanTrackTitle(raw: string): string {
  return raw
    .replace(/\s*[\[(][^)\]]*[\])]/g, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function extractArtistAndTitle(track: Track): { artist: string; title: string } {
  const title = cleanTrackTitle(track.title)
  const sep = title.match(/\s[-–—]\s/)
  if (sep && sep.index !== undefined) {
    const a = cleanArtistName(title.slice(0, sep.index))
    const t = cleanTrackTitle(title.slice(sep.index + sep[0].length))
    if (a && t) return { artist: a, title: t }
  }
  return { artist: cleanArtistName(track.artist) || 'Indie', title }
}

export const normTitle = (s: string) =>
  cleanTrackTitle(s)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export const normArtist = (s: string) =>
  cleanArtistName(s)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Curated sonic neighborhood graph: maps artist / micro-genre / mood keywords -> related artists & genre tag. */
const AFFINITY_CLUSTERS: Array<{
  match: RegExp
  genre: string
  neighbors: string[]
}> = [
  {
    match: /stress relief|meditation|relaxing|healing|sleep|calm piano|rain sound|432\s?hz|528\s?hz|binaural|spa music|zen|study ambient|deep focus|max richter|ludovico einaudi|olafur arnalds|yiruma|brian eno/i,
    genre: 'Ambient & Stress Relief',
    neighbors: [
      'Brian Eno', 'Max Richter', 'Ólafur Arnalds', 'Nils Frahm', 'Ludovico Einaudi',
      'Hammock', 'Stars of the Lid', 'Grouper', 'Yiruma', 'Ryuichi Sakamoto',
      'ambient sleep piano', 'calm meditation ambient', 'peaceful instrumental stress relief',
    ],
  },
  {
    match: /breakcore|webcore|dreamcore|weirdcore|ambient jungle|dnb|drum and bass|glitch|sewerslvt|cynthoni|machine girl|goreshit|aphex twin|boards of canada|burial|oneheart|øneheart|antent|reidenshi|instupendo|pastel ghost|crystal castles|snow strippers|salem|ice\b|u werent really here|weren't really here|phonk|dark ambient|vaporwave|liminal/i,
    genre: 'Experimental / Dreamcore / Ambient',
    neighbors: [
      'Øneheart', 'reidenshi', 'Antent', 'Aphex Twin', 'Boards of Canada', 'Burial',
      'Pastel Ghost', 'Crystal Castles', 'Sewerslvt', 'Machine Girl', 'Instupendo',
      'Snow Strippers', 'Grouper', 'ambient breakcore', 'dreamcore ambient', 'ethereal dark ambient',
    ],
  },
  {
    match: /daft punk|justice|kavinsky|french house|modjo|stardust|parcels|gesaffelstein|french 79|m83|phoenix|empire of the sun|chromeo|l'imperatrice|cassius|madeon|porter robinson/i,
    genre: 'French House & Synth',
    neighbors: [
      'Daft Punk', 'Justice', 'Kavinsky', 'Parcels', 'Modjo', 'Stardust',
      'M83', 'Phoenix', 'Empire of the Sun', 'L’Impératrice', 'French 79',
      'Disclosure', 'Porter Robinson', 'Madeon', 'Gesaffelstein', 'Chromeo',
    ],
  },
  {
    match: /radiohead|thom yorke|jeff buckley|muse|pixies|smiths|blur|oasis|smashing pumpkins|nirvana|deftones|coldplay|keane|travis|snow patrol|arctic monkeys|strokes|interpol|slowdive|mazzy star|my bloody valentine|shoegaze|post-punk|late night drive home/i,
    genre: 'Alternative Rock & Shoegaze',
    neighbors: [
      'Radiohead', 'Jeff Buckley', 'The Smiths', 'Muse', 'Arctic Monkeys', 'The Strokes',
      'Pixies', 'Blur', 'Mazzy Star', 'Smashing Pumpkins', 'Cigarettes After Sex', 'Tame Impala',
      'Coldplay', 'Keane', 'Oasis', 'Interpol', 'Slowdive', 'Deftones', 'late night drive home',
    ],
  },
  {
    match: /ravyn lenae|rex orange|sza|kali uchis|steve lacy|frank ocean|daniel caesar|omar apollo|brent faiyaz|clairo|men i trust|beabadoobee|laufey|mac demarco|faye webster/i,
    genre: 'Alt R&B & Indie',
    neighbors: [
      'Ravyn Lenae', 'Frank Ocean', 'SZA', 'Kali Uchis', 'Steve Lacy', 'Daniel Caesar',
      'Rex Orange County', 'Omar Apollo', 'Brent Faiyaz', 'Men I Trust', 'Clairo',
      'Faye Webster', 'Laufey', 'Mac DeMarco', 'Blood Orange', 'Solange',
    ],
  },
  {
    match: /weeknd|billie eilish|dua lipa|taylor swift|lorde|lana del rey|harry styles|bruno mars|ariana|olivia rodrigo|sabrina|charli/i,
    genre: 'Modern Pop & Synth',
    neighbors: [
      'The Weeknd', 'Daft Punk', 'Lana Del Rey', 'Billie Eilish', 'Lorde', 'Frank Ocean',
      'Tame Impala', 'Dua Lipa', 'SZA', 'Sabrina Carpenter', 'Bruno Mars', 'The 1975',
      'Troye Sivan', 'Gracie Abrams', 'Conan Gray',
    ],
  },
  {
    match: /tulus|niki|hindia|pamungkas|sal priadi|feast|reality club|bernadya|sheila on 7|dewa|payung teduh|fourtwnty|keshi|joji|rich brian|stephanie poetri/i,
    genre: 'Indo & Asian Indie',
    neighbors: [
      'NIKI', 'Joji', 'Keshi', 'Tulus', 'Hindia', 'Reality Club', 'Pamungkas',
      'Sal Priadi', 'Bernadya', 'Fourtwnty', 'Sheila On 7', 'Kunto Aji', 'Yura Yunita',
    ],
  },
  {
    match: /kiasmos|bonobo|fred again|four tet|floating points|bicep|caribou|disclosure|kaytranada|jamie xx|flume|odesza|tycho|rufus du sol/i,
    genre: 'Electronic & Ambient',
    neighbors: [
      'Fred again..', 'Four Tet', 'Bonobo', 'Kaytranada', 'Jamie xx', 'Bicep',
      'Disclosure', 'RÜFÜS DU SOL', 'Flume', 'Caribou', 'Tycho', 'ODESZA', 'Floating Points',
    ],
  },
  {
    match: /beatles|pink floyd|queen|fleetwood mac|david bowie|led zeppelin|rolling stones|elton john|stevie wonder|marvin gaye/i,
    genre: 'Classic Rock & Soul',
    neighbors: [
      'The Beatles', 'Pink Floyd', 'Fleetwood Mac', 'David Bowie', 'Queen',
      'Stevie Wonder', 'Marvin Gaye', 'Elton John', 'Talking Heads', 'The Velvet Underground',
    ],
  },
  {
    match: /kendrick|tyler|kanye|drake|travis scott|j cole|mf doom|a\$ap|childish gambino|anderson paak|mac miller/i,
    genre: 'Hip-Hop & Neo-Soul',
    neighbors: [
      'Kendrick Lamar', 'Tyler, The Creator', 'Mac Miller', 'Anderson .Paak',
      'Childish Gambino', 'Frank Ocean', 'Kaytranada', 'MF DOOM', 'J. Cole', 'SZA',
    ],
  },
]

/**
 * Matches ONLY the current seed track (artist + title + iTunes genre + real YouTube tags)
 * to its exact sonic cluster so playback NEVER mood-swings into unrelated older history!
 */
export function findSeedCluster(
  artist: string,
  title: string,
  genre?: string,
  ytTags: readonly string[] = [],
): { genre: string; neighbors: string[] } | null {
  const haystack = `${artist} ${title} ${genre || ''} ${ytTags.join(' ')}`
  for (const cluster of AFFINITY_CLUSTERS) {
    if (cluster.match.test(haystack)) {
      return { genre: cluster.genre, neighbors: cluster.neighbors }
    }
  }
  return null
}

const DEFAULT_DIVERSE_ARTISTS = [
  'Radiohead',
  'Frank Ocean',
  'Tame Impala',
  'The Weeknd',
  'Lana Del Rey',
  'Arctic Monkeys',
  'NIKI',
  'Fred again..',
  'SZA',
  'Cigarettes After Sex',
  'Daft Punk',
  'Fleetwood Mac',
]

export function shuffleArr<T>(items: readonly T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

/** Builds a weighted TasteProfile from recent plays (highest weight on latest session) + liked tracks. */
export function buildTasteProfile(recent: readonly Track[], liked: readonly Track[]): TasteProfile {
  const artistScores = new Map<string, { name: string; score: number }>()
  const genreScores = new Map<string, number>()

  const bump = (t: Track, weight: number) => {
    const { artist } = extractArtistAndTitle(t)
    const key = normArtist(artist)
    if (key && key !== 'local file' && key !== 'youtube official iframe' && key !== 'youtube music') {
      const prev = artistScores.get(key)
      artistScores.set(key, { name: prev?.name || artist, score: (prev?.score || 0) + weight })
    }
    if (t.genre) {
      genreScores.set(t.genre, (genreScores.get(t.genre) || 0) + weight)
    }
  }

  // Recent plays weighted heavily toward the latest 6 songs in the session
  recent.slice(0, 14).forEach((t, idx) => {
    const recencyWeight = Math.max(1.5, 8 - idx * 0.65)
    bump(t, recencyWeight)
  })
  // Liked songs add lasting taste gravity
  liked.slice(0, 20).forEach(t => bump(t, 4.5))

  const sortedArtists = [...artistScores.values()].sort((a, b) => b.score - a.score).map(x => x.name)
  const hasHistory = sortedArtists.length > 0

  // Infer matched sonic clusters & neighbors
  const neighborPool: string[] = []
  const inferredGenres: string[] = []
  const seenNeighbor = new Set<string>()

  const addNeighbor = (name: string) => {
    const k = normArtist(name)
    if (!seenNeighbor.has(k)) {
      seenNeighbor.add(k)
      neighborPool.push(name)
    }
  }

  for (const artist of sortedArtists.slice(0, 6)) {
    for (const cluster of AFFINITY_CLUSTERS) {
      if (cluster.match.test(artist)) {
        if (!inferredGenres.includes(cluster.genre)) inferredGenres.push(cluster.genre)
        for (const n of cluster.neighbors) addNeighbor(n)
      }
    }
  }

  // Also check explicit genres if clusters didn't match
  const sortedGenres = [...genreScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([g]) => g)

  const topGenres = [...new Set([...inferredGenres, ...sortedGenres])].slice(0, 3)

  // Always include user's own top artists in the related pool (unless we want pure discovery)
  const relatedArtists =
    neighborPool.length > 0
      ? neighborPool
      : hasHistory
        ? [...sortedArtists.slice(0, 5), ...shuffleArr(DEFAULT_DIVERSE_ARTISTS).slice(0, 6)]
        : shuffleArr(DEFAULT_DIVERSE_ARTISTS)

  const label = hasHistory
    ? sortedArtists.length >= 2
      ? `Based on ${sortedArtists[0]}, ${sortedArtists[1]}${topGenres[0] ? ` & ${topGenres[0]}` : ''}`
      : `Based on ${sortedArtists[0]}${topGenres[0] ? ` · ${topGenres[0]}` : ''}`
    : 'Curated multi-artist essentials'

  return {
    topArtists: sortedArtists.slice(0, 6),
    topGenres,
    relatedArtists,
    label,
    hasHistory,
  }
}

async function safeSearch(q: string, signal?: AbortSignal): Promise<Track[]> {
  try {
    return await provider.search(q, signal)
  } catch {
    return []
  }
}

/**
 * Enforces multi-artist variety: at most `maxPerArtist` tracks per artist and zero duplicate titles.
 */
export function diversifyTracks(
  candidates: readonly Track[],
  options: {
    maxPerArtist?: number
    limit?: number
    excludeIds?: Set<string>
    excludeTitles?: Set<string>
  } = {},
): Track[] {
  const { maxPerArtist = 2, limit = 18, excludeIds = new Set(), excludeTitles = new Set() } = options
  const seenIds = new Set(excludeIds)
  const seenTitles = new Set(excludeTitles)
  const artistCounts = new Map<string, number>()
  const out: Track[] = []

  for (const t of candidates) {
    if (out.length >= limit) break
    if (!t.id || seenIds.has(t.id)) continue
    const tKey = normTitle(t.title)
    if (!tKey || seenTitles.has(tKey)) continue

    const aKey = normArtist(extractArtistAndTitle(t).artist)
    const count = artistCounts.get(aKey) || 0
    if (count >= maxPerArtist) continue

    seenIds.add(t.id)
    seenTitles.add(tKey)
    artistCounts.set(aKey, count + 1)
    out.push(t)
  }

  return out
}

export interface HomeFeed {
  profile: TasteProfile
  featured: Track | undefined
  pickedForYou: Track[]
  recommended: Track[]
}

/**
 * Generates a genuinely diverse, personalized Home feed:
 * - `featured`: Top taste-matched highlight
 * - `pickedForYou`: Multi-artist quick picks (1 track per artist, distinct from Recommended)
 * - `recommended`: Multi-artist recommendations tuned to listening history + genres (max 2 per artist)
 */
export async function buildHomeFeed(
  recent: readonly Track[],
  liked: readonly Track[],
  signal?: AbortSignal,
  timeSlotArtists: readonly string[] = [],
  cooldownArtists: readonly string[] = [],
): Promise<HomeFeed> {
  const profile = buildTasteProfile(recent, liked)
  const cooldownSet = new Set(cooldownArtists.map(normArtist).filter(Boolean))

  // Blend time-of-day favorite artists (Spotify Daylist vibe) at the front, skipping 24h-cooled artists
  const boostedPool = [
    ...timeSlotArtists.filter(a => !cooldownSet.has(normArtist(a))),
    ...shuffleArr(profile.relatedArtists).filter(a => !cooldownSet.has(normArtist(a))),
  ]
  const queries = [...new Set(boostedPool)].slice(0, 6)
  if (profile.topGenres[0] && queries.length < 7) {
    queries.push(`${profile.topGenres[0]} essentials`)
  }

  const batches = await Promise.all(queries.map(q => safeSearch(q, signal)))
  if (signal?.aborted) {
    return { profile, featured: undefined, pickedForYou: [], recommended: [] }
  }

  // Interleave top results from each artist batch so every artist gets fair representation
  const interleaved: Track[] = []
  const maxLen = Math.max(0, ...batches.map(b => b.length))
  for (let i = 0; i < Math.min(maxLen, 10); i++) {
    for (const batch of batches) {
      if (batch[i]) interleaved.push(batch[i])
    }
  }

  // Picked for you: 10 super-varied tracks (STRICTLY 1 track per artist!)
  const pickedForYou = diversifyTracks(shuffleArr(interleaved), {
    maxPerArtist: 1,
    limit: 10,
  })

  // Featured hero: first fresh track from pickedForYou (or first interleaved)
  const featured = pickedForYou[0] ?? interleaved[0]

  // Recommended: 18 tracks from many artists, excluding exact titles already shown in Picked for you
  const pickedIds = new Set(pickedForYou.map(t => t.id))
  const pickedTitles = new Set(pickedForYou.map(t => normTitle(t.title)))
  const recommended = diversifyTracks(interleaved, {
    maxPerArtist: 2,
    limit: 18,
    excludeIds: pickedIds,
    excludeTitles: pickedTitles,
  })

  // Fallback if results were sparse
  const finalRecommended =
    recommended.length >= 6
      ? recommended
      : diversifyTracks(interleaved, { maxPerArtist: 2, limit: 16 })

  return {
    profile,
    featured,
    pickedForYou,
    recommended: finalRecommended,
  }
}
