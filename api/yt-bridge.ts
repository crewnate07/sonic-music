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

interface DeezerList<T> {
  data?: T[]
}

interface ITunesItem {
  trackId: number
  trackName: string
  artistName: string
  collectionName?: string
  trackTimeMillis?: number
  artworkUrl100?: string
  previewUrl?: string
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
  source: 'bridge' | 'ai'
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

const AI_SYSTEM_PROMPT = `Kamu adalah kurator musik spesialis underground & micro-genre (ambient, liminal, atmospheric phonk, breakcore, dreamcore, lo-fi, slowed/reverb, indie niche). Tugasmu menyusun 8 rekomendasi lagu lanjutan yang sangat cocok secara tekstur audio, tempo, atmosfer, dan energi dengan lagu yang sedang diputar serta riwayat terakhir pendengar.
Aturan ketat:
1. DILARANG merekomendasikan lagu pop/EDM/hip-hop mainstream yang generik kecuali riwayat pendengar memang mainstream.
2. Hindari lagu, artis, dan karakter suara yang mirip dengan daftar skippedTracks.
3. Hanya keluarkan lagu dan artis nyata yang benar-benar ada (jangan mengarang judul atau kolaborasi fiktif).
4. Jangan mengulang lagu dari excludeKeys atau recentHistory, dan maksimal 1 lagu per artis agar variatif.
5. Jawab HANYA dengan JSON valid tanpa teks tambahan: {"tracks":[{"title":"...","artist":"..."}]}.`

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
      // 1. Try Deezer first (fast, reliable artwork + preview)
      const dz = await fetchJson<DeezerList<DeezerTrack>>(
        `https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=1`,
        { timeoutMs: 2000 },
      )
      const bestDz = dz?.data?.[0]
      if (bestDz) {
        return { matched: true, track: toBridgeTrack(bestDz, 'ai', 'Sonic Vibe') }
      }

      // 2. Fallback to iTunes Search for artwork & duration
      const it = await fetchJson<{ results?: ITunesItem[] }>(
        `https://itunes.apple.com/search?media=music&entity=song&limit=1&term=${encodeURIComponent(q)}`,
        { timeoutMs: 1800 },
      )
      const bestIt = it?.results?.[0]
      if (bestIt) {
        const title = sanitizeTitle(bestIt.trackName) || bestIt.trackName
        const artist = bestIt.artistName || item.artist
        return {
          matched: true,
          track: {
            id: `ai-it-${bestIt.trackId}`,
            title,
            artist,
            album: bestIt.collectionName || undefined,
            duration: Math.round((bestIt.trackTimeMillis || 0) / 1000),
            hue: hashHue(`${bestIt.trackId}${artist}`),
            version: detectVersion(title),
            src: bestIt.previewUrl || '',
            thumb: bestIt.artworkUrl100 || undefined,
            artwork: bestIt.artworkUrl100 ? bestIt.artworkUrl100.replace('100x100', '600x600') : undefined,
            downloadAllowed: false as const,
            source: 'ai' as const,
            sourceLabel: 'Sonic Vibe',
          },
        }
      }

      // 3. Unmatched ultra-underground (YouTube/SoundCloud exclusive) — keep metadata for lazy YouTube resolve
      const slug = norm(`${item.artist}-${item.title}`).slice(0, 28) || String(Date.now())
      return {
        matched: false,
        track: {
          id: `ai-ug-${slug}`,
          title: item.title,
          artist: item.artist,
          duration: 0,
          hue: hashHue(`${item.artist}${item.title}`),
          version: detectVersion(item.title),
          src: '',
          downloadAllowed: false as const,
          source: 'ai' as const,
          sourceLabel: 'Sonic Vibe',
        },
      }
    }),
  )

  const matchedTracks: BridgeTrack[] = []
  const undergroundTracks: BridgeTrack[] = []
  for (const r of settled) {
    if (r.status !== 'fulfilled' || !r.value) continue
    if (r.value.matched) matchedTracks.push(r.value.track)
    else if (undergroundTracks.length < 4) undergroundTracks.push(r.value.track)
  }

  return [...matchedTracks, ...undergroundTracks]
}

async function runInvisibleAICurator(params: {
  seedTitle: string
  seedArtist: string
  durationSec?: number
  vibe: string
  recentHistory: TrackRef[]
  skippedTracks: TrackRef[]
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

  const rawArtist = String(body.artist ?? q.artist ?? '').trim()
  const rawTitle = String(body.title ?? q.title ?? '').trim()
  const vibe = String(body.vibe ?? q.vibe ?? 'all')
    .trim()
    .toLowerCase()
  const durationSec = Number(body.durationSec ?? q.durationSec ?? 0) || undefined
  const excludeList = parseStringList(body.excludeKeys ?? q.excludeKeys)
  const skippedTracks = parseTrackRefList(body.skippedTracks ?? q.skippedTracks ?? q.skip)
  const recentHistory = parseTrackRefList(body.recentHistory ?? q.recentHistory).slice(-5)

  if (!rawArtist && !rawTitle) {
    return res.status(400).json({ tracks: [], reason: '', provider: 'none', aiUsed: false })
  }

  const isVibeRescue = skippedTracks.length >= 2
  const isNicheOrEdit = NICHE_CURATION_RE.test(rawTitle) || NICHE_CURATION_RE.test(rawArtist)
  const hasPersonalSignals = skippedTracks.length > 0 || recentHistory.length > 0

  // Never let Vercel CDN cache personalized Vibe Rescue / session-steered responses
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

  // Smart Trigger 2 (Vibe Rescue) & Trigger 3 (Niche/Edit): run AI curator IN PARALLEL from t=0 to beat Vercel 10s limit!
  const shouldPreTriggerAI = (isVibeRescue || isNicheOrEdit) && vibe !== 'artist'
  const aiPromise = shouldPreTriggerAI
    ? runInvisibleAICurator({
        seedTitle: sanitizedTitle || rawTitle,
        seedArtist: primaryArtist || rawArtist,
        durationSec,
        vibe,
        recentHistory,
        skippedTracks,
        excludeTitleKeys,
        excludePairKeys,
        skippedArtists,
        triggerReason: isVibeRescue ? 'vibe-rescue' : 'niche-edit',
      })
    : Promise.resolve(null)

  // Tier 1 & Tier 2: Deezer anchor + (max 1x) MusicBrainz/ListenBrainz in parallel
  const [trackSearch, lbTracks] = await Promise.all([
    primaryArtist && baseTitleForLookup
      ? fetchJson<DeezerList<DeezerTrack>>(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(`${primaryArtist} ${baseTitleForLookup}`)}&limit=5`,
          { timeoutMs: 2800 },
        )
      : Promise.resolve(null),
    (vibe === 'all' || vibe === 'discover') && !isVibeRescue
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

  // Await pre-triggered AI OR invoke Smart Trigger 1 (Fallback Tier 3: < 4 valid tracks)
  let aiResult = await aiPromise
  if (!aiResult && !shouldPreTriggerAI && baseTracks.length < 4) {
    aiResult = await runInvisibleAICurator({
      seedTitle: sanitizedTitle || rawTitle,
      seedArtist: primaryArtist || rawArtist,
      durationSec,
      vibe,
      recentHistory,
      skippedTracks,
      excludeTitleKeys,
      excludePairKeys,
      skippedArtists,
      triggerReason: 'fallback-sparse',
    })
  }

  // Blend Sonic Vibe (AI) tracks cleanly at the front, deduping against Deezer/LB tracks
  const finalTracks: BridgeTrack[] = []
  const finalSeen = new Set<string>()
  const pushUnique = (t: BridgeTrack) => {
    const key = normalizeKey(t.artist, t.title)
    if (finalSeen.has(key)) return
    finalSeen.add(key)
    finalTracks.push(t)
  }

  if (aiResult?.tracks.length) {
    for (const t of aiResult.tracks) pushUnique(t)
    for (const t of baseTracks) pushUnique(t)
    reason = isVibeRescue
      ? `Sonic Vibe · Retuned from your session`
      : `Sonic Vibe · ${matchedArtistName || sanitizedTitle}`
  } else {
    for (const t of baseTracks) pushUnique(t)
  }

  return res.status(200).json({
    tracks: finalTracks.slice(0, 18),
    reason,
    provider: aiResult ? `ai:${aiResult.providerName}+${baseProvider}` : baseProvider,
    aiUsed: Boolean(aiResult?.tracks.length),
  })
}
