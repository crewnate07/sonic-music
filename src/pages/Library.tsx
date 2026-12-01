import { useState } from 'react'
import { Clock, Heart, Play, Shuffle, Trash2 } from 'lucide-react'
import { useLibrary } from '../state/LibraryContext'
import { usePlayer } from '../audio/PlayerContext'
import { useLens } from '../hooks/useLens'
import TrackRow from '../components/TrackRow'

type Tab = 'liked' | 'recent'

export default function Library({ onBrowse }: { onBrowse: () => void }) {
  const lib = useLibrary()
  const p = usePlayer()
  const [tab, setTab] = useState<Tab>('liked')
  const seg = useLens(tab)

  const tracks = tab === 'liked' ? lib.liked : lib.recent

  const playAll = (shuffled = false) => {
    if (!tracks.length) return
    const list = shuffled ? [...tracks].sort(() => Math.random() - 0.5) : tracks
    p.play(list[0], list)
  }

  return (
    <div className="home-head">
      <div className="page-kicker mono">Your Archive · Stored Locally</div>
      <h1 className="page-title">
        Personal <span className="serif">library.</span>
      </h1>

      <div className="seg-row">
        <div ref={seg.ref} className="seg lg-pill lg-live" role="tablist" aria-label="Library view">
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
            aria-selected={tab === 'liked'}
            data-current={tab === 'liked'}
            onClick={() => setTab('liked')}
          >
            Liked Songs · {lib.liked.length}
          </button>
          <button
            type="button"
            role="tab"
            className="seg__btn"
            aria-selected={tab === 'recent'}
            data-current={tab === 'recent'}
            onClick={() => setTab('recent')}
          >
            Recently Played · {lib.recent.length}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {tracks.length > 0 && (
            <>
              <button type="button" className="btn-solid" style={{ height: 40, padding: '0 18px' }} onClick={() => playAll(false)}>
                <Play size={15} fill="currentColor" /> Play all
              </button>
              <button type="button" className="btn-glass lg-pill lg-live" style={{ height: 40, padding: '0 16px' }} onClick={() => playAll(true)}>
                <Shuffle size={14} /> Shuffle
              </button>
            </>
          )}
          {tab === 'recent' && lib.recent.length > 0 && (
            <button
              type="button"
              className="btn-glass lg-pill lg-live"
              style={{ height: 40, padding: '0 14px', color: 'var(--ink-2)' }}
              onClick={lib.clearRecent}
              aria-label="Clear play history"
            >
              <Trash2 size={14} /> Clear
            </button>
          )}
        </div>
      </div>

      {tracks.length === 0 ? (
        <div className="empty-block">
          {tab === 'liked' ? (
            <>
              <Heart size={26} style={{ color: 'var(--accent)' }} />
              <h3>No liked songs yet</h3>
              <p>Tap the heart icon on any track row, mini player, or press L while listening to save songs here.</p>
            </>
          ) : (
            <>
              <Clock size={26} style={{ color: 'var(--ink-3)' }} />
              <h3>Your listening history is empty</h3>
              <p>Tracks you play across Home, Search, or Playlists will automatically appear here.</p>
            </>
          )}
          <button type="button" className="btn-solid" style={{ marginTop: 10 }} onClick={onBrowse}>
            Explore music
          </button>
        </div>
      ) : (
        <div className="index">
          {tracks.map((t, i) => (
            <TrackRow key={`${tab}-${t.id}`} t={t} list={tracks} n={i + 1} />
          ))}
        </div>
      )}
    </div>
  )
}
