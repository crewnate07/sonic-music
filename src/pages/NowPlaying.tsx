import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Download, Heart, Loader2, MicVocal, Music, Shuffle, Tv } from 'lucide-react'
import { usePlayer } from '../audio/PlayerContext'
import { useTime } from '../audio/TimeContext'
import { useLibrary } from '../state/LibraryContext'
import { Controls, Seek, Volume } from '../components/PlayerBar'
import TrackRow from '../components/TrackRow'
import { artOf } from '../lib'
import { useLens } from '../hooks/useLens'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { RADIO_VIBES } from '../services/radioService'
import { fetchLyrics, type LyricsData } from '../services/lyricsService'
import { enrichTrackMetadata } from '../services/theaudiodb'

type Tab = 'queue' | 'lyrics'

const hdArtCache = new Map<string, string | null>()

/** Isolated synced-lyrics component: ONLY this subscribes to TimeContext when Lyrics tab is open. */
function SyncedLyricsList({
  lines,
  reduced,
  onSeek,
  manualScrollUntil,
}: {
  lines: LyricsData['synced']
  reduced: boolean
  onSeek: (s: number) => void
  manualScrollUntil: React.MutableRefObject<number>
}) {
  const { time } = useTime()
  const activeLineRef = useRef<HTMLButtonElement>(null)

  const activeLyricIdx = useMemo(() => {
    let idx = -1
    for (let i = 0; i < lines.length; i++) {
      if (time + 0.25 >= lines[i].time) idx = i
      else break
    }
    return idx
  }, [lines, time])

  useEffect(() => {
    if (activeLyricIdx < 0 || reduced) return
    if (Date.now() < manualScrollUntil.current) return
    activeLineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [activeLyricIdx, reduced, manualScrollUntil])

  return (
    <div className="lyrics__list">
      {lines.map((line, i) => {
        const state = i === activeLyricIdx ? 'active' : i < activeLyricIdx ? 'past' : 'future'
        return (
          <button
            key={`${line.time}-${i}`}
            ref={state === 'active' ? activeLineRef : undefined}
            type="button"
            className="lyrics__line"
            data-state={state}
            onClick={() => {
              manualScrollUntil.current = 0
              onSeek(line.time)
            }}
          >
            {line.text}
          </button>
        )
      })}
    </div>
  )
}

/** Immersive full-screen player with YouTube-Music-style Up Next vibe chips, Autoplay radio & smart shuffle. */
export default function NowPlaying({ close }: { close: () => void }) {
  const p = usePlayer()
  const lib = useLibrary()
  const t = p.track
  const reduced = useReducedMotion()
  const [tab, setTab] = useState<Tab>('queue')
  const [leaving, setLeaving] = useState(false)
  const [lyrics, setLyrics] = useState<LyricsData | null>(null)
  const [lyricsLoading, setLyricsLoading] = useState(false)
  const [hdArtwork, setHdArtwork] = useState<string | null>(null)
  const tabs = useLens(tab)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null)
  const manualScrollUntil = useRef(0)
  const timer = useRef<number>()

  // Lazily enrich HD 1000x1000 artwork from TheAudioDB exclusively in NowPlaying (saves mobile RAM in lists)
  useEffect(() => {
    if (!t) { setHdArtwork(null); return }
    const key = `${t.artist}|${t.album || t.title}`.toLowerCase()
    if (hdArtCache.has(key)) {
      setHdArtwork(hdArtCache.get(key) ?? null)
      return
    }
    let cancelled = false
    setHdArtwork(null)
    enrichTrackMetadata(t.artist, t.album)
      .then(meta => {
        const best = meta.albumArtHQ || meta.albumArt || meta.artistThumb || null
        hdArtCache.set(key, best)
        if (!cancelled && best) setHdArtwork(best)
      })
      .catch(() => {
        hdArtCache.set(key, null)
      })
    return () => { cancelled = true }
  }, [t])

  // Infinite scroll in Up Next: scrolling near bottom automatically appends more vibe-locked tracks
  useEffect(() => {
    if (tab !== 'queue' || !p.autoplay || !t) return
    const el = loadMoreSentinelRef.current
    if (!el) return
    const io = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) p.loadMoreRadio()
      },
      { rootMargin: '220px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [tab, p.autoplay, p.loadMoreRadio, t])

  // Fetch synced/plain lyrics from LRCLIB whenever the active track changes
  useEffect(() => {
    if (!t) { setLyrics(null); return }
    const ac = new AbortController()
    setLyricsLoading(true)
    fetchLyrics(t, ac.signal)
      .then(data => { if (!ac.signal.aborted) setLyrics(data) })
      .catch(() => { if (!ac.signal.aborted) setLyrics(null) })
      .finally(() => { if (!ac.signal.aborted) setLyricsLoading(false) })
    return () => ac.abort()
  }, [t])

  const requestClose = useCallback(() => {
    if (reduced) { close(); return }
    setLeaving(true)
    timer.current = window.setTimeout(close, 260)
  }, [close, reduced])

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    closeBtn.current?.focus({ preventScroll: true })
    const html = document.documentElement
    const before = html.style.overflow
    html.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') requestClose() }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      html.style.overflow = before
      window.clearTimeout(timer.current)
      prev?.focus?.({ preventScroll: true })
    }
  }, [requestClose])

  if (!t) {
    return (
      <div className="np" role="dialog" aria-modal="true" aria-label="Now Playing">
        <div className="np__top"><button ref={closeBtn} type="button" className="np__close lg-circle" onClick={close} aria-label="Close"><ChevronDown /></button></div>
        <div className="np__body"><div className="np__empty"><strong>Nothing is playing</strong><p>Pick a track to start listening.</p></div></div>
      </div>
    )
  }

  const art = hdArtwork || artOf(t)
  const upcoming = [...p.priorityQueue, ...p.upNextQueue]

  return (
    <div className={`np${leaving ? ' np--out' : ''}`} role="dialog" aria-modal="true" aria-label={`Now Playing: ${t.title}`}>
      <div className="np__bg" aria-hidden="true">
        <img className="np__bg-a" src={art} alt="" />
        <img className="np__bg-b" src={art} alt="" />
        <div className="np__veil" />
      </div>

      <header className="np__top">
        <button ref={closeBtn} type="button" className="np__close lg-circle lg-live" onClick={requestClose} aria-label="Close Now Playing">
          <ChevronDown size={22} />
        </button>
        <div className="np__source mono">
          {p.activeSource === 'youtube'
            ? 'YouTube Official · Full Track'
            : p.activeSource === 'full-audio'
              ? 'Local Audio · Full Quality'
              : 'Audio Preview · Ready'}
        </div>
        <div ref={tabs.ref} className="np__tabs lg-pill lg-live" role="tablist" aria-label="Side panel">
          {tabs.style && <span className="nav-lens" data-moving={tabs.moving || undefined} style={tabs.style} aria-hidden="true" />}
          {(['queue', 'lyrics'] as const).map(id => (
            <button
              key={id}
              type="button"
              role="tab"
              className="np__tab"
              aria-selected={tab === id}
              data-current={tab === id}
              onClick={() => setTab(id)}
            >
              {id === 'queue' ? 'Up Next' : 'Lyrics'}
            </button>
          ))}
        </div>
      </header>

      <div className="np__body">
        <section className="np__stage" aria-label="Player">
          <div className="np__art" data-playing={p.playing}>
            <img src={art} alt={`${t.title} artwork`} draggable={false} />
          </div>

          <div className="np__info">
            <div style={{ minWidth: 0 }}>
              <h1 className="np__title">{t.title}</h1>
              <p className="np__artist">
                {t.artist}
                {t.version !== 'original' && (
                  <span className="mono" style={{ fontSize: '0.7rem', marginLeft: 10, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                    {t.version}
                  </span>
                )}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {p.activeSource === 'youtube' && (
                <button
                  type="button"
                  className="np__dl lg-pill lg-live"
                  onClick={() => p.setVideoExpanded(!p.videoExpanded)}
                  aria-pressed={p.videoExpanded}
                >
                  <Tv size={14} /> {p.videoExpanded ? 'Hide Video' : 'Video'}
                </button>
              )}
              <button
                type="button"
                className="np__close lg-circle lg-live"
                style={{ width: 40, height: 40, color: lib.isLiked(t.id) ? '#fa233b' : '#fff' }}
                onClick={() => lib.toggleLike(t)}
                aria-label={lib.isLiked(t.id) ? 'Unlike track' : 'Like track'}
                aria-pressed={lib.isLiked(t.id)}
              >
                <Heart size={18} fill={lib.isLiked(t.id) ? 'currentColor' : 'none'} />
              </button>
              {t.downloadAllowed && t.downloadUrl && (
                <a href={t.downloadUrl} download className="np__dl lg-pill lg-live">
                  <Download size={14} /> MP3
                </a>
              )}
            </div>
          </div>

          <Seek />
          <Controls big />
          <div className="np__vol"><Volume /></div>
          {p.error && <p role="alert" style={{ margin: 0, fontSize: '0.85rem', color: '#ff8a96' }}>{p.error}</p>}
        </section>

        <aside className="np__panel" role="tabpanel" aria-label={tab === 'queue' ? 'Up Next' : 'Lyrics'}>
          {tab === 'queue' ? (
            <>
              <div className="np__panel-head">
                <h2>Up Next</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {p.radioLoading && (
                    <span className="np__radio-loading mono">
                      <Loader2 size={12} className="animate-spin" /> Tuning radio…
                    </span>
                  )}
                  <span className="mono">
                    {p.autoplay ? `∞ · ${String(upcoming.length).padStart(2, '0')} QUEUED` : `${String(upcoming.length).padStart(2, '0')} UPCOMING`}
                  </span>
                </div>
              </div>

              {/* YouTube-Music-style Vibe / Mood Filter Chips */}
              <div className="np__chips" role="group" aria-label="Tune Up Next radio vibe">
                {RADIO_VIBES.map(v => (
                  <button
                    key={v.id}
                    type="button"
                    className="np__chip"
                    data-active={p.radioVibe === v.id}
                    aria-pressed={p.radioVibe === v.id}
                    onClick={() => p.setRadioVibe(v.id)}
                  >
                    {v.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="np__chip np__chip--shuffle"
                  onClick={p.reshuffleUpcoming}
                  title="Reshuffle upcoming queue"
                >
                  <Shuffle size={12} aria-hidden="true" /> Shuffle mix
                </button>
              </div>

              {/* Autoplay Endless Radio Bar */}
              <div className="np__autoplay">
                <div>
                  <p className="np__autoplay-title">Autoplay</p>
                  <p className="np__autoplay-sub">
                    {p.radioReason || 'Add similar tracks from your session taste automatically'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={p.autoplay}
                  aria-label="Toggle Autoplay Radio"
                  className="ios-switch"
                  data-on={p.autoplay}
                  onClick={() => p.setAutoplay(!p.autoplay)}
                >
                  <span className="ios-switch__thumb" aria-hidden="true" />
                </button>
              </div>

              {/* Playing Now + Manual Priority + Up Next Queue */}
              <div className="index">
                <TrackRow key={`now-${t.id}`} t={t} list={p.queue} n={1} />
                {upcoming.map((q, i) => (
                  <TrackRow
                    key={`up-${q.id}`}
                    t={q}
                    list={p.queue}
                    n={i + 2}
                    onRemove={() => p.removeFromQueue(q.id)}
                  />
                ))}
              </div>

              {p.autoplay && (
                <div ref={loadMoreSentinelRef} className="np__more">
                  <button
                    type="button"
                    className="np__chip"
                    disabled={p.radioLoading}
                    onClick={p.loadMoreRadio}
                  >
                    {p.radioLoading ? (
                      <>
                        <Loader2 size={12} className="animate-spin" /> Loading more tracks…
                      </>
                    ) : (
                      'Load more into ∞ queue'
                    )}
                  </button>
                </div>
              )}

              {upcoming.length === 0 && !p.radioLoading && (
                <div className="np__empty" style={{ marginTop: 14, padding: '28px 18px' }}>
                  <strong>Queue complete</strong>
                  <p>Turn Autoplay on or pick a vibe chip above to keep the music going.</p>
                </div>
              )}
            </>
          ) : (
            <div
              className="lyrics"
              onWheel={() => { manualScrollUntil.current = Date.now() + 4000 }}
              onTouchStart={() => { manualScrollUntil.current = Date.now() + 4000 }}
            >
              <div className="np__panel-head">
                <h2>Lyrics</h2>
                <span className="mono">
                  {lyricsLoading
                    ? 'FETCHING…'
                    : lyrics?.synced.length
                      ? 'SYNCED · TAP LINE TO SEEK'
                      : lyrics?.plain.length
                        ? 'PLAIN LYRICS'
                        : 'LRCLIB'}
                </span>
              </div>

              {lyricsLoading ? (
                <div className="lyrics__loading">
                  <Loader2 size={22} className="animate-spin" />
                  <span>Finding time-synced lyrics…</span>
                </div>
              ) : lyrics?.instrumental ? (
                <div className="np__empty">
                  <Music size={26} aria-hidden="true" />
                  <strong>Instrumental track</strong>
                  <p>No vocals detected — just sit back and enjoy the sound.</p>
                </div>
              ) : lyrics?.synced.length ? (
                <SyncedLyricsList
                  lines={lyrics.synced}
                  reduced={reduced}
                  onSeek={p.seek}
                  manualScrollUntil={manualScrollUntil}
                />
              ) : lyrics?.plain.length ? (
                <div className="lyrics__plain">
                  {lyrics.plain.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              ) : (
                <div className="np__empty">
                  <MicVocal size={26} aria-hidden="true" />
                  <strong>Lyrics not found</strong>
                  <p>We couldn’t find lyrics for “{t.title}” on LRCLIB yet.</p>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
