import { useEffect, useMemo, useState } from 'react'
import { ArrowUpDown, Search as SearchIcon, SearchX, X } from 'lucide-react'
import { searchYouTubeCatalog } from '../services/youtubeEngine'
import { provider as itunesProvider } from '../services/itunesProvider'
import type { Track, Version } from '../types'
import TrackRow from '../components/TrackRow'
import { useLens } from '../hooks/useLens'

const VERSIONS: ('all' | Version)[] = ['all', 'original', 'remix', 'sped-up', 'slowed', 'live', 'instrumental']

const MOODS = [
  { id: '01', title: 'Late Night Electronic', sub: 'Daft Punk, Fred again.., Cult Member', query: 'electronic ambient official audio', color: '#fa233b' },
  { id: '02', title: 'Alternative & Shoegaze', sub: 'Radiohead, Slowdive, Arctic Monkeys', query: 'radiohead alternative rock official', color: '#f59e0b' },
  { id: '03', title: 'Alt R&B & Soul', sub: 'Frank Ocean, Ravyn Lenae, SZA', query: 'frank ocean sza r&b official', color: '#0ea5e9' },
  { id: '04', title: 'Dreamcore & Underground', sub: 'Øneheart, Snow Strippers, WIV', query: 'dreamcore ambient breakcore', color: '#10b981' },
  { id: '05', title: 'Indo & Asian Indie', sub: 'NIKI, Joji, Tulus, Hindia', query: 'niki joji indie official audio', color: '#ec4899' },
  { id: '06', title: 'Ambient & Stress Relief', sub: 'Brian Eno, Nils Frahm, Calm Piano', query: 'ambient stress relief calm piano', color: '#f97316' },
]

interface Props {
  q: string
  input: string
  onInputChange: (v: string) => void
  onSubmitNow: (v: string) => void
}

export default function Search({ q, input, onInputChange, onSubmitNow }: Props) {
  const [res, setRes] = useState<Track[]>()
  const [sourceUsed, setSourceUsed] = useState<'youtube' | 'itunes'>('youtube')
  const [err, setErr] = useState(false)
  const [filter, setFilter] = useState<'all' | Version>('all')
  const [sort, setSort] = useState<'relevance' | 'title' | 'duration'>('relevance')
  const seg = useLens(filter)

  useEffect(() => {
    const clean = q.trim()
    if (!clean) {
      setRes(undefined)
      setErr(false)
      return
    }
    const ac = new AbortController()
    setRes(undefined)
    setErr(false)

    // Primary: YouTube Music official catalog (full tracks + real durations + 24h localStorage cache)
    // Seamless fallback to iTunes catalog if YouTube daily quota is reached or no key is configured.
    searchYouTubeCatalog(clean, ac.signal)
      .then(tracks => {
        if (ac.signal.aborted) return
        setSourceUsed('youtube')
        setRes(tracks)
      })
      .catch(async e => {
        if (e?.name === 'AbortError' || ac.signal.aborted) return
        try {
          const fallback = await itunesProvider.search(clean, ac.signal)
          if (ac.signal.aborted) return
          setSourceUsed('itunes')
          setRes(fallback)
        } catch (err2) {
          if ((err2 as Error)?.name !== 'AbortError' && !ac.signal.aborted) setErr(true)
        }
      })

    return () => ac.abort()
  }, [q])

  const list = useMemo(() => {
    const filtered = (res ?? []).filter(t => filter === 'all' || t.version === filter)
    if (sort === 'title') return [...filtered].sort((a, b) => a.title.localeCompare(b.title))
    if (sort === 'duration') return [...filtered].sort((a, b) => a.duration - b.duration)
    return filtered
  }, [res, filter, sort])

  return (
    <div className="search-head">
      <div className="page-kicker mono">
        {sourceUsed === 'youtube' ? 'YouTube Music · Full Track Catalog' : 'Catalog Fallback · iTunes'}
      </div>
      <h1 className="page-title">
        Search <span className="serif">YouTube Music.</span>
      </h1>

      <form
        onSubmit={e => {
          e.preventDefault()
          onSubmitNow(input)
        }}
      >
        <label className="search-bar-lg lg-pill lg-live">
          <SearchIcon size={19} aria-hidden="true" />
          <input
            value={input}
            onChange={e => onInputChange(e.target.value)}
            placeholder="Search any song, artist, remix, or niche track on YouTube…"
            aria-label="Search YouTube Music"
          />
          {input && (
            <button
              type="button"
              className="search-bar-lg__clear"
              onClick={() => {
                onInputChange('')
                onSubmitNow('')
              }}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </label>
      </form>

      {!q.trim() ? (
        <section className="sec" aria-labelledby="moods-heading">
          <div className="sec-head">
            <h2 id="moods-heading">Browse by mood</h2>
            <span className="mono">06 YouTube Music queries</span>
          </div>
          <div className="mood-grid">
            {MOODS.map(m => (
              <button
                key={m.id}
                type="button"
                className="mood-card"
                onClick={() => {
                  onInputChange(m.query)
                  onSubmitNow(m.query)
                }}
              >
                <span className="mood-card__swatch" style={{ background: m.color }} aria-hidden="true" />
                <span className="mood-card__idx mono">{m.id} / YOUTUBE MUSIC</span>
                <div>
                  <h3 className="mood-card__title">{m.title}</h3>
                  <p className="mood-card__sub">{m.sub}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <>
          <div className="seg-row">
            <div ref={seg.ref} className="seg lg-pill lg-live" role="tablist" aria-label="Filter by version">
              {seg.style && (
                <span
                  className="nav-lens"
                  data-moving={seg.moving || undefined}
                  style={seg.style}
                  aria-hidden="true"
                />
              )}
              {VERSIONS.map(v => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={filter === v}
                  data-current={filter === v}
                  className="seg__btn"
                  onClick={() => setFilter(v)}
                >
                  {v}
                </button>
              ))}
            </div>

            <label className="sort-pill lg-pill lg-live">
              <ArrowUpDown size={14} aria-hidden="true" />
              <select
                aria-label="Sort results"
                value={sort}
                onChange={e => setSort(e.target.value as 'relevance' | 'title' | 'duration')}
              >
                <option value="relevance">Relevance</option>
                <option value="title">Title A–Z</option>
                <option value="duration">Duration</option>
              </select>
            </label>
          </div>

          {err ? (
            <div className="empty-block" role="alert">
              <SearchX size={24} style={{ color: 'var(--accent)' }} />
              <h3>Search failed</h3>
              <p>Could not reach YouTube Music right now. Please try again.</p>
            </div>
          ) : !res ? (
            <div className="index">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="skel" style={{ height: 54, margin: '10px 0', borderRadius: 12 }} />
              ))}
            </div>
          ) : list.length > 0 ? (
            <>
              <div className="sec-head" style={{ marginBottom: 12 }}>
                <h2>Results for “{q}”</h2>
                <span className="mono">
                  {String(list.length).padStart(2, '0')} {sourceUsed === 'youtube' ? 'YouTube full tracks' : 'catalog tracks'}
                </span>
              </div>
              <div className="index">
                {list.map((t, i) => (
                  <TrackRow key={t.id} t={t} list={list} n={i + 1} radioOnPlay />
                ))}
              </div>
            </>
          ) : (
            <div className="empty-block">
              <SearchX size={24} style={{ color: 'var(--ink-3)' }} />
              <h3>No matches for “{q}”</h3>
              <p>Try a different artist or song title, or switch the version filter back to All.</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
