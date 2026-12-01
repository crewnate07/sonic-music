import { useEffect, useMemo, useState } from 'react'
import { ArrowUpDown, Search as SearchIcon, SearchX, X } from 'lucide-react'
import { provider } from '../services/itunesProvider'
import type { Track, Version } from '../types'
import TrackRow from '../components/TrackRow'
import { useLens } from '../hooks/useLens'

const VERSIONS: ('all' | Version)[] = ['all', 'original', 'remix', 'sped-up', 'slowed', 'live', 'instrumental']

const MOODS = [
  { id: '01', title: 'Late Night Electronic', sub: 'Kiasmos, Fred again.., Bonobo', query: 'electronic ambient', color: '#fa233b' },
  { id: '02', title: 'Indie & Dream Pop', sub: 'Cigarettes After Sex, Men I Trust', query: 'dream pop indie', color: '#f59e0b' },
  { id: '03', title: 'Modern Pop Essentials', sub: 'The Weeknd, Dua Lipa, Billie Eilish', query: 'top pop hits', color: '#0ea5e9' },
  { id: '04', title: 'Jazz & Neo-Soul', sub: 'Robert Glasper, Tom Misch, Laufey', query: 'neo soul jazz', color: '#10b981' },
  { id: '05', title: 'Lo-Fi & Focus', sub: 'Instrumental beats & study grooves', query: 'lofi chill beats', color: '#ec4899' },
  { id: '06', title: 'Acoustic Sessions', sub: 'Stripped back vocals & studio live', query: 'acoustic live session', color: '#f97316' },
]

interface Props {
  q: string
  input: string
  onInputChange: (v: string) => void
}

export default function Search({ q, input, onInputChange }: Props) {
  const [res, setRes] = useState<Track[]>()
  const [err, setErr] = useState(false)
  const [filter, setFilter] = useState<'all' | Version>('all')
  const [sort, setSort] = useState<'relevance' | 'title' | 'duration'>('relevance')
  const seg = useLens(filter)

  useEffect(() => {
    if (!q.trim()) {
      setRes(undefined)
      setErr(false)
      return
    }
    const ac = new AbortController()
    setRes(undefined)
    setErr(false)
    provider
      .search(q, ac.signal)
      .then(setRes)
      .catch(e => e.name !== 'AbortError' && setErr(true))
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
      <div className="page-kicker mono">Discover · iTunes Catalog</div>
      <h1 className="page-title">
        Search <span className="serif">everything.</span>
      </h1>

      <label className="search-bar-lg lg-pill lg-live">
        <SearchIcon size={19} aria-hidden="true" />
        <input
          value={input}
          onChange={e => onInputChange(e.target.value)}
          placeholder="Artists, tracks, albums, or moods…"
          aria-label="Search catalog"
        />
        {input && (
          <button
            type="button"
            className="search-bar-lg__clear"
            onClick={() => onInputChange('')}
            aria-label="Clear search"
          >
            <X size={15} />
          </button>
        )}
      </label>

      {!q.trim() ? (
        <section className="sec" aria-labelledby="moods-heading">
          <div className="sec-head">
            <h2 id="moods-heading">Browse by mood</h2>
            <span className="mono">06 curated queries</span>
          </div>
          <div className="mood-grid">
            {MOODS.map(m => (
              <button
                key={m.id}
                type="button"
                className="mood-card"
                onClick={() => onInputChange(m.query)}
              >
                <span className="mood-card__swatch" style={{ background: m.color }} aria-hidden="true" />
                <span className="mood-card__idx mono">{m.id} / CURATED</span>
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
              <p>Could not reach the iTunes catalog right now. Please try again.</p>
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
                <span className="mono">{String(list.length).padStart(2, '0')} tracks</span>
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
              <p>Try a different artist name, or switch the version filter back to All.</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
