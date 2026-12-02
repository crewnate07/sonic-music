import { useState } from 'react'
import { Heart, ListEnd, ListPlus, ListStart, Pause, Play, Radio, Trash2 } from 'lucide-react'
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

/** One row of the album-liner-note style track index with quick Play Next, Add to Queue, Radio, Like and Playlist actions. */
export default function TrackRow({ t, list, n, onRemove, radioOnPlay = false }: TrackRowProps) {
  const p = usePlayer()
  const lib = useLibrary()
  const [picking, setPicking] = useState(false)

  const active = p.track?.id === t.id
  const playing = active && p.playing
  const liked = lib.isLiked(t.id)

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
          </span>
          <span className="tr__meta">
            <span className="tr__title" style={{ display: 'flex', alignItems: 'center' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
              {p.isManuallyQueued(t.id) && <span className="tr__queued-badge mono">Next</span>}
            </span>
            <span className="tr__artist" style={{ display: 'block' }}>{t.artist}</span>
          </span>
          <span className="tr__tag mono">{t.version !== 'original' ? t.version : ''}</span>
          <span className="tr__dur mono">{t.duration > 0 ? fmt(t.duration) : t.youtubeId ? 'FULL' : '—'}</span>
        </button>

        <div className="tr-actions">
          <button
            type="button"
            className="tr-act"
            aria-label={`Play ${t.title} next`}
            title="Play next"
            onClick={() => p.playNext(t)}
          >
            <ListStart size={14} />
          </button>
          <button
            type="button"
            className="tr-act"
            aria-label={`Add ${t.title} to queue`}
            title="Add to queue"
            onClick={() => p.addToQueue(t)}
          >
            <ListEnd size={14} />
          </button>
          <button
            type="button"
            className="tr-act"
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
            className="tr-act"
            aria-label={`Add ${t.title} to playlist`}
            title="Add to playlist"
            onClick={() => setPicking(true)}
          >
            <ListPlus size={15} />
          </button>
          {onRemove && (
            <button
              type="button"
              className="tr-act"
              aria-label={`Remove ${t.title} from playlist`}
              onClick={onRemove}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {picking && <PlaylistPickerModal track={t} onClose={() => setPicking(false)} />}
    </>
  )
}
