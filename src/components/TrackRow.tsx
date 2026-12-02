import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Heart, ListEnd, ListPlus, ListStart, MoreVertical, Pause, Play, Radio, Trash2, X } from 'lucide-react'
import type { Track } from '../types'
import { usePlayer } from '../audio/PlayerContext'
import { useLibrary } from '../state/LibraryContext'
import { coverArt, fmt, grad, thumbOf } from '../lib'
import { Eq } from './PlayerBar'
import { PlaylistPickerModal } from './PlaylistPickerModal'

export function Cover({ hue, title, className = '', artwork }: { hue: number; title?: string; className?: string; artwork?: string }) {
  return artwork
    ? <img src={artwork} alt="" aria-hidden draggable={false} loading="lazy" decoding="async" className={`shrink-0 select-none rounded-lg object-cover ${className}`} />
    : <img src={coverArt(hue, title)} alt="" aria-hidden draggable={false} loading="lazy" decoding="async" className={`shrink-0 select-none rounded-lg object-cover ${className}`} style={{ background: grad(hue) }} />
}

interface TrackRowProps {
  t: Track
  list: Track[]
  n: number
  onRemove?: () => void
  /** When true (Search / YouTube results), clicking a song starts a YouTube Music Smart Radio instead of queueing search duplicates. */
  radioOnPlay?: boolean
}

/** One row of the album-liner-note style track index. Desktop shows inline actions; Mobile collapses to Like + ⋮ Action Sheet. */
export default function TrackRow({ t, list, n, onRemove, radioOnPlay = false }: TrackRowProps) {
  const p = usePlayer()
  const lib = useLibrary()
  const [picking, setPicking] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)

  const active = p.track?.id === t.id
  const playing = active && p.playing
  const liked = lib.isLiked(t.id)

  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  const handlePlay = () => {
    if (active) {
      p.toggle()
    } else if (radioOnPlay) {
      p.startRadio(t)
    } else {
      p.play(t, list)
    }
  }

  return (
    <>
      <div className="tr-wrap">
        <button
          type="button"
          onClick={handlePlay}
          className="tr"
          data-active={active}
          aria-label={`${playing ? 'Pause' : 'Play'} ${t.title} by ${t.artist}`}
        >
          <span className="tr__n mono">
            {playing ? <Eq /> : <span className="tr__n-num">{String(n).padStart(2, '0')}</span>}
            <span className="tr__n-icon">
              {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            </span>
          </span>
          <span className="tr__art">
            <img src={thumbOf(t)} alt="" draggable={false} loading="lazy" decoding="async" />
            {playing && <span className="tr__art-eq" aria-hidden="true"><Eq /></span>}
          </span>
          <span className="tr__meta">
            <span className="tr__title" style={{ display: 'flex', alignItems: 'center' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
              {p.isManuallyQueued(t.id) && <span className="tr__queued-badge mono">Next</span>}
            </span>
            <span className="tr__artist" style={{ display: 'block' }}>
              {t.artist}
              {t.duration > 0 && <span className="tr__artist-dur mono"> · {fmt(t.duration)}</span>}
            </span>
          </span>
          <span className="tr__tag mono">{t.version !== 'original' ? t.version : ''}</span>
          <span className="tr__dur mono">{t.duration > 0 ? fmt(t.duration) : t.youtubeId ? 'FULL' : '—'}</span>
        </button>

        <div className="tr-actions">
          <button
            type="button"
            className="tr-act tr-act--desktop"
            aria-label={`Play ${t.title} next`}
            title="Play next"
            onClick={() => p.playNext(t)}
          >
            <ListStart size={14} />
          </button>
          <button
            type="button"
            className="tr-act tr-act--desktop"
            aria-label={`Add ${t.title} to queue`}
            title="Add to queue"
            onClick={() => p.addToQueue(t)}
          >
            <ListEnd size={14} />
          </button>
          <button
            type="button"
            className="tr-act tr-act--desktop"
            aria-label={`Start radio from ${t.title}`}
            title="Start Radio mix"
            onClick={() => p.startRadio(t)}
          >
            <Radio size={14} />
          </button>
          <button
            type="button"
            className="tr-act"
            data-liked={liked}
            aria-label={liked ? `Remove ${t.title} from Liked` : `Like ${t.title}`}
            aria-pressed={liked}
            onClick={() => lib.toggleLike(t)}
          >
            <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className="tr-act tr-act--desktop"
            aria-label={`Add ${t.title} to playlist`}
            title="Add to playlist"
            onClick={() => setPicking(true)}
          >
            <ListPlus size={15} />
          </button>
          {onRemove && (
            <button
              type="button"
              className="tr-act tr-act--desktop"
              aria-label={`Remove ${t.title} from playlist`}
              onClick={onRemove}
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            className="tr-act tr-act--more"
            aria-label={`More actions for ${t.title}`}
            aria-haspopup="dialog"
            onClick={() => setSheetOpen(true)}
          >
            <MoreVertical size={16} />
          </button>
        </div>
      </div>

      {sheetOpen &&
        createPortal(
          <div
            className="tas-backdrop"
            role="presentation"
            onClick={e => { if (e.target === e.currentTarget) setSheetOpen(false) }}
          >
            <section className="tas lg-sheet" role="dialog" aria-modal="true" aria-label={`Actions for ${t.title}`}>
              <div className="qd__handle" aria-hidden="true" />
              <div className="tas__head">
                <span className="tas__art">
                  <img src={thumbOf(t)} alt="" draggable={false} />
                </span>
                <div className="tas__meta">
                  <strong>{t.title}</strong>
                  <span>
                    {t.artist}
                    {t.duration > 0 ? ` · ${fmt(t.duration)}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className="qd__close lg-circle"
                  onClick={() => setSheetOpen(false)}
                  aria-label="Close actions"
                >
                  <X size={17} />
                </button>
              </div>

              <div className="tas__list">
                <button
                  type="button"
                  className="tas__item"
                  onClick={() => {
                    p.playNext(t)
                    setSheetOpen(false)
                  }}
                >
                  <ListStart size={18} />
                  <span>Putar Berikutnya</span>
                </button>
                <button
                  type="button"
                  className="tas__item"
                  onClick={() => {
                    p.addToQueue(t)
                    setSheetOpen(false)
                  }}
                >
                  <ListEnd size={18} />
                  <span>Tambah ke Antrean</span>
                </button>
                <button
                  type="button"
                  className="tas__item"
                  onClick={() => {
                    p.startRadio(t)
                    setSheetOpen(false)
                  }}
                >
                  <Radio size={18} />
                  <span>Mulai Radio Mix</span>
                </button>
                <button
                  type="button"
                  className="tas__item"
                  onClick={() => {
                    lib.toggleLike(t)
                    setSheetOpen(false)
                  }}
                >
                  <Heart size={18} fill={liked ? 'currentColor' : 'none'} style={liked ? { color: 'var(--accent)' } : undefined} />
                  <span>{liked ? 'Hapus dari Disukai' : 'Sukai Lagu'}</span>
                </button>
                <button
                  type="button"
                  className="tas__item"
                  onClick={() => {
                    setSheetOpen(false)
                    setPicking(true)
                  }}
                >
                  <ListPlus size={18} />
                  <span>Tambah ke Playlist</span>
                </button>
                {onRemove && (
                  <button
                    type="button"
                    className="tas__item tas__item--danger"
                    onClick={() => {
                      onRemove()
                      setSheetOpen(false)
                    }}
                  >
                    <Trash2 size={18} />
                    <span>Hapus dari Daftar</span>
                  </button>
                )}
              </div>
            </section>
          </div>,
          document.body,
        )}

      {picking && createPortal(<PlaylistPickerModal track={t} onClose={() => setPicking(false)} />, document.body)}
    </>
  )
}
