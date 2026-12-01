// Official YouTube Music Full-Track Search + Local Audio Files (Offline MP3/FLAC)
import { useRef, useState } from 'react'
import { FolderOpen, KeyRound, Loader2, Music2, Search, Trash2, Tv, X } from 'lucide-react'
import { getYouTubeApiKey, searchYouTubeCatalog } from '../services/youtubeEngine'
import { usePlayer } from '../audio/PlayerContext'
import { useLens } from '../hooks/useLens'
import TrackRow from '../components/TrackRow'
import { YouTubeConverter } from '../components/YouTubeConverter'
import type { Track } from '../types'

type Mode = 'youtube' | 'local'

const QUICK_SEARCHES = [
  'Creep Radiohead',
  'The Weeknd Blinding Lights',
  'NIKI Lowkey',
  'Daft Punk Instant Crush',
  'Billie Eilish Birds of a Feather',
  'Tulus Hati-Hati di Jalan',
]

function parseLocalFilename(fileName: string): { title: string; artist: string } {
  const clean = fileName.replace(/\.[^/.]+$/, '').trim()
  const parts = clean.split(/\s+-\s+/)
  if (parts.length >= 2) {
    return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() }
  }
  return { title: clean || 'Local Track', artist: 'Local File' }
}

function readAudioDuration(url: string): Promise<number> {
  return new Promise(resolve => {
    const a = new Audio()
    a.preload = 'metadata'
    a.onloadedmetadata = () => resolve(isFinite(a.duration) ? Math.round(a.duration) : 0)
    a.onerror = () => resolve(0)
    a.src = url
  })
}

export default function DownloadPage({ onOpenSettings }: { onOpenSettings: () => void }) {
  const player = usePlayer()
  const [mode, setMode] = useState<Mode>('youtube')
  const seg = useLens(mode)

  // YouTube Music official search state
  const [query, setQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [results, setResults] = useState<Track[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')

  // Local audio files state
  const [localTracks, setLocalTracks] = useState<Track[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const hasKey = Boolean(getYouTubeApiKey()) || player.hasYouTubeKey

  const runSearch = async (raw: string) => {
    const q = raw.trim()
    if (!q) return
    setQuery(q)
    setActiveQuery(q)
    setSearching(true)
    setError('')

    try {
      const list = await searchYouTubeCatalog(q)
      setResults(list)
      if (list.length === 0) setError(`No embeddable YouTube music results found for “${q}”.`)
    } catch (err) {
      if (err instanceof Error && err.message === 'NO_API_KEY') {
        setError('Add your free YouTube Data API v3 key in Settings to search all official YouTube tracks.')
      } else {
        setError(err instanceof Error ? err.message : 'YouTube search failed')
      }
      setResults([])
    } finally {
      setSearching(false)
    }
  }

  const handleLocalFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const audioFiles = Array.from(files).filter(
      f => f.type.startsWith('audio/') || /\.(mp3|flac|m4a|wav|ogg|aac|opus)$/i.test(f.name),
    )
    if (!audioFiles.length) return

    const created = await Promise.all(
      audioFiles.map(async (file, idx) => {
        const objectUrl = URL.createObjectURL(file)
        const duration = await readAudioDuration(objectUrl)
        const { title, artist } = parseLocalFilename(file.name)
        const hue = Math.abs((file.name.charCodeAt(0) * 37 + idx * 53) % 360)
        return {
          id: `local-${file.name}-${file.size}-${file.lastModified}`,
          title,
          artist,
          duration,
          hue,
          version: 'original' as const,
          src: objectUrl,
          isFullStream: true,
        } satisfies Track
      }),
    )

    setLocalTracks(prev => {
      const existing = new Set(prev.map(t => t.id))
      return [...created.filter(t => !existing.has(t.id)), ...prev]
    })
  }

  const clearLocal = () => {
    localTracks.forEach(t => {
      if (t.src.startsWith('blob:')) URL.revokeObjectURL(t.src)
    })
    setLocalTracks([])
  }

  return (
    <div className="home-head">
      <div className="page-kicker mono">Full-Length Playback · Official Sources</div>
      <h1 className="page-title">
        YouTube <span className="serif">&amp; Local.</span>
      </h1>

      <div className="seg-row">
        <div ref={seg.ref} className="seg lg-pill lg-live" role="tablist" aria-label="Full music source">
          {seg.style && (
            <span
              className="nav-lens"
              data-moving={seg.moving || undefined}
              style={seg.style}
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            role="tab"
            className="seg__btn"
            aria-selected={mode === 'youtube'}
            data-current={mode === 'youtube'}
            onClick={() => setMode('youtube')}
          >
            YouTube Music
          </button>
          <button
            type="button"
            role="tab"
            className="seg__btn"
            aria-selected={mode === 'local'}
            data-current={mode === 'local'}
            onClick={() => setMode('local')}
          >
            Local Audio · {localTracks.length}
          </button>
        </div>

        {mode === 'youtube' && !hasKey && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="btn-glass lg-pill lg-live"
            style={{ height: 40, padding: '0 16px', fontSize: '0.8rem' }}
          >
            <KeyRound size={14} /> Add YouTube API Key
          </button>
        )}
      </div>

      {mode === 'youtube' ? (
        <>
          <form
            className="dl-search"
            style={{ marginTop: 0 }}
            onSubmit={e => {
              e.preventDefault()
              runSearch(query)
            }}
          >
            <label className="search-bar-lg lg-pill lg-live" style={{ marginTop: 0, flex: 1 }}>
              <Search size={18} aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search any official song on YouTube (e.g. Creep Radiohead)…"
                aria-label="Search YouTube Music"
                disabled={searching}
              />
              {query && !searching && (
                <button
                  type="button"
                  className="search-bar-lg__clear"
                  onClick={() => {
                    setQuery('')
                    setActiveQuery('')
                    setResults([])
                    setError('')
                  }}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </label>

            <button
              type="submit"
              disabled={searching || !query.trim()}
              className="btn-solid"
              style={{ height: 54, padding: '0 24px', opacity: searching || !query.trim() ? 0.45 : 1 }}
            >
              {searching ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Searching…
                </>
              ) : (
                'Search'
              )}
            </button>
          </form>

          {/* Quick official search chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            {QUICK_SEARCHES.map(term => (
              <button
                key={term}
                type="button"
                className="btn-glass lg-pill lg-live"
                style={{ height: 34, padding: '0 14px', fontSize: '0.76rem' }}
                onClick={() => runSearch(term)}
              >
                {term}
              </button>
            ))}
          </div>

          {error && (
            <div className="yt-card__alert" role="alert" style={{ marginTop: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <span>{error}</span>
              {!hasKey && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="btn-solid"
                  style={{ height: 34, padding: '0 14px', fontSize: '0.76rem' }}
                >
                  Open Settings
                </button>
              )}
            </div>
          )}

          {searching && (
            <div className="index" style={{ marginTop: 28 }}>
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="skel" style={{ height: 54, margin: '10px 0', borderRadius: 12 }} />
              ))}
            </div>
          )}

          {!searching && results.length > 0 && (
            <section className="sec" style={{ marginTop: 32 }}>
              <div className="sec-head">
                <h2>YouTube results for “{activeQuery}”</h2>
                <span className="mono">{String(results.length).padStart(2, '0')} full tracks</span>
              </div>
              <div className="index">
                {results.map((t, i) => (
                  <TrackRow key={t.id} t={t} list={results} n={i + 1} radioOnPlay />
                ))}
              </div>
            </section>
          )}

          {!searching && results.length === 0 && !error && (
            <div className="empty-block" style={{ marginTop: 28 }}>
              <Tv size={26} style={{ color: 'var(--ink-3)' }} />
              <h3>Stream official full-length tracks</h3>
              <p>
                {hasKey
                  ? 'Search any artist or song above — Sonic streams the official YouTube track in full and lets you like or save it to playlists.'
                  : 'Add a free YouTube Data API v3 key in Settings to unlock full search across YouTube, or paste any YouTube URL below right now without an API key.'}
              </p>
            </div>
          )}

          <section className="sec">
            <div className="sec-head">
              <h2>Direct YouTube link</h2>
              <span className="mono">Works with zero API key</span>
            </div>
            <YouTubeConverter />
          </section>
        </>
      ) : (
        <section style={{ marginTop: 8 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.flac,.m4a,.wav,.ogg"
            multiple
            style={{ display: 'none' }}
            onChange={e => handleLocalFiles(e.target.files)}
          />

          <div
            className="empty-block"
            style={{ marginTop: 0, cursor: 'pointer' }}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault()
              handleLocalFiles(e.dataTransfer.files)
            }}
          >
            <FolderOpen size={28} style={{ color: 'var(--accent)' }} />
            <h3>Drop MP3, FLAC, or M4A files here</h3>
            <p>Play your own offline music library in full quality directly inside Sonic — nothing is uploaded anywhere.</p>
            <button type="button" className="btn-solid" style={{ marginTop: 8 }}>
              Choose audio files
            </button>
          </div>

          {localTracks.length > 0 && (
            <div className="sec">
              <div className="sec-head">
                <h2>Loaded local files</h2>
                <button type="button" className="dl-text-btn" onClick={clearLocal}>
                  <Trash2 size={13} style={{ display: 'inline', marginRight: 4 }} /> Clear all
                </button>
              </div>
              <div className="index">
                {localTracks.map((t, i) => (
                  <TrackRow key={t.id} t={t} list={localTracks} n={i + 1} />
                ))}
              </div>
            </div>
          )}

          {localTracks.length === 0 && (
            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', color: 'var(--ink-3)' }} className="mono">
              <Music2 size={14} /> Tip: Name files “Artist - Title.mp3” for automatic metadata splitting.
            </div>
          )}
        </section>
      )}
    </div>
  )
}
