import { useEffect } from 'react'
import { ArrowDown, ArrowUp, Cloud, Loader2, Play, Radio, Shuffle, Trash2, X } from 'lucide-react'
import { usePlayer } from '../audio/PlayerContext'
import { fmt, thumbOf } from '../lib'
import type { Track } from '../types'
import { Eq } from './PlayerBar'

function sourceBadge(t: Track): { label: string; isVibe: boolean } {
  if (t.source === 'ai' || t.sourceLabel === 'Sonic Vibe') {
    return { label: 'Sonic Vibe', isVibe: true }
  }
  if (t.sourceLabel === 'Community Mix' || t.sourceLabel === 'Community YT' || t.sourceLabel === 'On Repeat') {
    return { label: t.sourceLabel, isVibe: true }
  }
  if (t.sourceLabel) return { label: t.sourceLabel, isVibe: false }
  if (t.isFullStream) return { label: 'Local', isVibe: false }
  if (t.youtubeId) return { label: 'YouTube', isVibe: false }
  if (t.id.startsWith('dz-') || t.id.startsWith('lb-')) return { label: 'Radio', isVibe: false }
  return { label: 'Catalog', isVibe: false }
}

interface QueueItemProps {
  track: Track
  index: number
  total: number
  onPlay: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}

function QueueItem({ track, index, total, onPlay, onMoveUp, onMoveDown, onRemove }: QueueItemProps) {
  const badge = sourceBadge(track)
  return (
    <div className="qd__row">
      <button type="button" className="qd__track" onClick={onPlay} aria-label={`Play ${track.title}`}>
        <span className="qd__art">
          <img src={thumbOf(track)} alt="" loading="lazy" decoding="async" draggable={false} />
        </span>
        <span className="qd__meta">
          <span className="qd__title">{track.title}</span>
          <span className="qd__sub">
            <span>{track.artist}</span>
            <span className="qd__badge mono" data-vibe={badge.isVibe || undefined}>{badge.label}</span>
          </span>
        </span>
        <span className="qd__dur mono">{track.duration > 0 ? fmt(track.duration) : '—'}</span>
      </button>

      <div className="qd__controls">
        <button
          type="button"
          className="qd__btn"
          disabled={index === 0}
          onClick={onMoveUp}
          aria-label={`Move ${track.title} up`}
          title="Move up"
        >
          <ArrowUp size={15} />
        </button>
        <button
          type="button"
          className="qd__btn"
          disabled={index === total - 1}
          onClick={onMoveDown}
          aria-label={`Move ${track.title} down`}
          title="Move down"
        >
          <ArrowDown size={15} />
        </button>
        <button
          type="button"
          className="qd__btn qd__btn--del"
          onClick={onRemove}
          aria-label={`Remove ${track.title}`}
          title="Remove"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  )
}

export default function QueueDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const p = usePlayer()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const cur = p.track
  const totalUpcoming = p.priorityQueue.length + p.upNextQueue.length

  return (
    <div className="qd-backdrop" role="presentation" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <section className="qd lg-sheet" role="dialog" aria-modal="true" aria-label="Playback Queue">
        <div className="qd__handle" aria-hidden="true" />

        <header className="qd__head">
          <div>
            <h2>Antrean</h2>
            <p className="mono">
              {totalUpcoming} TERSISA · {p.autoplay ? 'AUTOPLAY ∞' : 'MANUAL'}
            </p>
          </div>
          <div className="qd__head-actions">
            {p.cloudSyncStatus !== 'off' && (
              <button
                type="button"
                className="qd__chip"
                onClick={() => void p.syncQueueNow()}
                disabled={p.cloudSyncStatus === 'syncing'}
                title="Sync antrean antar-device (Laptop ↔ HP)"
              >
                {p.cloudSyncStatus === 'syncing' ? <Loader2 size={13} className="animate-spin" /> : <Cloud size={13} />}
                {p.cloudSyncStatus === 'syncing' ? 'Sync…' : 'Cloud'}
              </button>
            )}
            <button
              type="button"
              className="qd__chip"
              onClick={p.reshuffleUpcoming}
              disabled={p.upNextQueue.length < 2}
              title="Reshuffle Up Next"
            >
              <Shuffle size={13} /> Acak
            </button>
            <button type="button" className="qd__close lg-circle" onClick={onClose} aria-label="Close Queue">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="qd__scroll">
          {/* 1. Sedang Diputar */}
          <div className="qd__sec">
            <div className="qd__sec-head">
              <span className="mono">SEDANG DIPUTAR</span>
            </div>
            {cur ? (
              <div className="qd__now">
                <span className="qd__art">
                  <img src={thumbOf(cur)} alt="" loading="lazy" decoding="async" draggable={false} />
                </span>
                <div className="qd__meta">
                  <span className="qd__title qd__title--active">
                    {p.playing ? <Eq /> : <Play size={12} fill="currentColor" />}
                    <span>{cur.title}</span>
                  </span>
                  <span className="qd__sub">
                    <span>{cur.artist}</span>
                    <span className="qd__badge mono" data-vibe={sourceBadge(cur).isVibe || undefined}>{sourceBadge(cur).label}</span>
                  </span>
                </div>
                <span className="qd__dur mono">{cur.duration > 0 ? fmt(cur.duration) : '—'}</span>
              </div>
            ) : (
              <p className="qd__empty">Belum ada lagu diputar.</p>
            )}
          </div>

          {/* 2. Diputar Berikutnya (Manual Priority Queue) */}
          {p.priorityQueue.length > 0 && (
            <div className="qd__sec">
              <div className="qd__sec-head">
                <span className="mono">DIPUTAR BERIKUTNYA (MANUAL · {p.priorityQueue.length})</span>
                <button type="button" className="qd__clear" onClick={p.clearManualQueue}>
                  Bersihkan
                </button>
              </div>
              <div className="qd__list">
                {p.priorityQueue.map((t, i) => (
                  <QueueItem
                    key={`prio-${t.id}`}
                    track={t}
                    index={i}
                    total={p.priorityQueue.length}
                    onPlay={() => p.play(t)}
                    onMoveUp={() => p.movePriority(i, -1)}
                    onMoveDown={() => p.movePriority(i, 1)}
                    onRemove={() => p.removePriority(t.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* 3. Up Next & Radio Bridge */}
          <div className="qd__sec">
            <div className="qd__sec-head">
              <span className="mono">UP NEXT & RADIO BRIDGE ({p.upNextQueue.length})</span>
              <label className="qd__auto">
                <span>Autoplay</span>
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
              </label>
            </div>

            {p.radioReason && (
              <p className="qd__reason">
                <Radio size={12} aria-hidden="true" /> {p.radioReason}
              </p>
            )}

            {p.upNextQueue.length > 0 ? (
              <div className="qd__list">
                {p.upNextQueue.map((t, i) => (
                  <QueueItem
                    key={`up-${t.id}`}
                    track={t}
                    index={i}
                    total={p.upNextQueue.length}
                    onPlay={() => p.play(t)}
                    onMoveUp={() => p.moveUpNext(i, -1)}
                    onMoveDown={() => p.moveUpNext(i, 1)}
                    onRemove={() => p.removeUpNext(t.id)}
                  />
                ))}
              </div>
            ) : (
              <p className="qd__empty">
                {p.radioLoading
                  ? 'Menarik rekomendasi otomatis…'
                  : 'Antrean otomatis kosong. Aktifkan Autoplay atau tekan Muat Radio.'}
              </p>
            )}

            {cur && p.autoplay && (
              <div className="qd__more">
                <button
                  type="button"
                  className="qd__chip"
                  disabled={p.radioLoading}
                  onClick={p.loadMoreRadio}
                >
                  {p.radioLoading ? (
                    <>
                      <Loader2 size={13} className="animate-spin" /> Memuat…
                    </>
                  ) : (
                    'Muat rekomendasi lagi'
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
