import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Download, Heart, Loader2, MicVocal, Shuffle, Tv } from 'lucide-react'
import { usePlayer } from '../audio/PlayerContext'
import { useLibrary } from '../state/LibraryContext'
import { Controls, Seek, Volume } from '../components/PlayerBar'
import TrackRow from '../components/TrackRow'
import { artOf } from '../lib'
import { useLens } from '../hooks/useLens'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { RADIO_VIBES } from '../services/radioService'

type Tab = 'queue' | 'lyrics'

/** Immersive full-screen player with YouTube-Music-style Up Next vibe chips, Autoplay radio & smart shuffle. */
export default function NowPlaying({ close }: { close: () => void }) {
  const p = usePlayer()
  const lib = useLibrary()
  const t = p.track
  const reduced = useReducedMotion()
  const [tab, setTab] = useState<Tab>('queue')
  const [leaving, setLeaving] = useState(false)
  const tabs = useLens(tab)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const timer = useRef<number>()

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

  const art = artOf(t)
  const curIdx = p.queue.findIndex(q => q.id === t.id)
  const upcoming = curIdx >= 0 ? p.queue.slice(curIdx + 1) : p.queue.filter(q => q.id !== t.id)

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
              : 'iTunes · 30s Preview'}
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
                  <span className="mono">{String(upcoming.length).padStart(2, '0')} UPCOMING</span>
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

              {/* Playing Now + Shuffled Up Next Queue */}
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

              {upcoming.length === 0 && !p.radioLoading && (
                <div className="np__empty" style={{ marginTop: 14, padding: '28px 18px' }}>
                  <strong>Queue complete</strong>
                  <p>Turn Autoplay on or pick a vibe chip above to keep the music going.</p>
                </div>
              )}
            </>
          ) : (
            <div className="np__empty">
              <MicVocal size={26} aria-hidden="true" />
              <strong>Lyrics are on the way</strong>
              <p>Time-synced lyrics arrive in a later update.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
