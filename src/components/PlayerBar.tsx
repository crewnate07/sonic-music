import type { CSSProperties } from 'react'
import { Heart, ListMusic, Loader2, Maximize2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Tv, Volume1, Volume2, VolumeX } from 'lucide-react'
import { usePlayer } from '../audio/PlayerContext'
import { useTime } from '../audio/TimeContext'
import { useLibrary } from '../state/LibraryContext'
import { fmt, thumbOf } from '../lib'

const fill = (v: number, max: number) => ({ '--p': `${Math.min(100, Math.max(0, (v / (max || 1)) * 100))}%` }) as CSSProperties

export const Eq = () => <span className="eq" aria-hidden="true"><i /><i /><i /></span>

/** Subscribes to isolated TimeContext so only the seek bar re-renders during playback. */
export const Seek = () => {
  const p = usePlayer()
  const { time, duration } = useTime()
  return (
    <div className="seek mono">
      <span>{fmt(time)}</span>
      <input
        aria-label="Seek"
        type="range"
        min={0}
        max={duration || 1}
        step={0.1}
        value={time}
        disabled={!p.track}
        onChange={e => p.seek(+e.target.value)}
        style={fill(time, duration || 1)}
        className="sx-range"
      />
      <span>{fmt(duration)}</span>
    </div>
  )
}

/** Isolated mobile progress hairline so PlayerBar never re-renders on time ticks. */
const HairlineProgress = () => {
  const { time, duration } = useTime()
  const pct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0
  return (
    <div className="mp__hairline" aria-hidden="true">
      <i style={{ transform: `scaleX(${pct / 100})` }} />
    </div>
  )
}

export const Volume = () => {
  const p = usePlayer()
  const v = p.muted ? 0 : p.volume
  const Icon = !v ? VolumeX : v < 0.5 ? Volume1 : Volume2
  return (
    <div className="vol">
      <button type="button" aria-label={p.muted ? 'Unmute' : 'Mute'} onClick={p.toggleMute}><Icon size={17} /></button>
      <input
        aria-label="Volume"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={v}
        onChange={e => p.setVolume(+e.target.value)}
        style={fill(v, 1)}
        className="sx-range"
      />
    </div>
  )
}

export const Controls = ({ big = false, onOpenQueue }: { big?: boolean; onOpenQueue?: () => void }) => {
  const p = usePlayer()
  const R = p.repeat === 'one' ? Repeat1 : Repeat
  const s = big ? 26 : 19
  return (
    <div className={`ctrls${big ? ' ctrls--big' : ''}`}>
      <button type="button" aria-label="Shuffle" aria-pressed={p.shuffle} data-on={p.shuffle} onClick={p.toggleShuffle} className="ctrl ctrl--minor">
        <Shuffle size={big ? 20 : 16} />
      </button>
      <button type="button" aria-label="Previous" onClick={p.prev} className="ctrl ctrl--prev">
        <SkipBack size={s} fill="currentColor" />
      </button>
      <button
        type="button"
        aria-label={p.playing ? 'Pause' : 'Play'}
        onClick={p.toggle}
        disabled={!p.track}
        data-playing={p.playing}
        className="ctrl-play"
      >
        {p.loading ? <Loader2 className="animate-spin" size={big ? 28 : 18} />
          : p.playing ? <Pause size={big ? 30 : 18} fill="currentColor" />
          : <Play size={big ? 30 : 18} fill="currentColor" style={{ marginLeft: big ? 4 : 2 }} />}
      </button>
      <button type="button" aria-label="Next" onClick={p.next} className="ctrl">
        <SkipForward size={s} fill="currentColor" />
      </button>
      {onOpenQueue && !big && (
        <button type="button" aria-label="Open Queue" onClick={onOpenQueue} className="ctrl ctrl--queue-mobile">
          <ListMusic size={17} />
        </button>
      )}
      <button type="button" aria-label={`Repeat: ${p.repeat}`} data-on={p.repeat !== 'off'} onClick={p.cycleRepeat} className="ctrl ctrl--minor">
        <R size={big ? 20 : 16} />
      </button>
    </div>
  )
}

/** Floating living Liquid Glass mini player. Shrinks with the tab bar while scrolling down on mobile. */
export default function PlayerBar({
  onOpen,
  onOpenQueue,
  compact,
}: {
  onOpen: () => void
  onOpenQueue: () => void
  compact: boolean
}) {
  const p = usePlayer()
  const lib = useLibrary()
  const t = p.track
  const liked = t ? lib.isLiked(t.id) : false
  const queueCount = p.priorityQueue.length + p.upNextQueue.length

  return (
    <div className="mp-wrap" data-compact={compact}>
      <div className="mp lg-pill lg-live" data-playing={p.playing}>
        <button type="button" onClick={onOpen} disabled={!t} className="mp__track" aria-label="Open Now Playing">
          <span className="mp__art">{t && <img src={thumbOf(t)} alt="" loading="lazy" decoding="async" draggable={false} />}</span>
          <span className="mp__meta">
            <span className="mp__title">
              {p.playing && <Eq />}
              <span>{t?.title ?? 'Not playing'}</span>
            </span>
            <span className="mp__artist" data-error={Boolean(p.error)}>
              {p.error ?? t?.artist ?? 'Pick a track to start listening'}
            </span>
          </span>
        </button>

        <div className="mp__center">
          <Controls onOpenQueue={onOpenQueue} />
          <div className="mp__seek"><Seek /></div>
        </div>

        <div className="mp__right">
          {p.activeSource === 'youtube' && (
            <button
              type="button"
              className="mp__expand"
              style={p.videoExpanded ? { color: 'var(--accent)' } : undefined}
              onClick={() => p.setVideoExpanded(!p.videoExpanded)}
              aria-label={p.videoExpanded ? 'Hide music video' : 'Show music video'}
              aria-pressed={p.videoExpanded}
              title={p.videoExpanded ? 'Hide video' : 'Show video'}
            >
              <Tv size={15} />
            </button>
          )}
          {t && (
            <button
              type="button"
              className="mp__expand"
              style={liked ? { color: 'var(--accent)' } : undefined}
              onClick={() => lib.toggleLike(t)}
              aria-label={liked ? 'Unlike track' : 'Like track'}
              aria-pressed={liked}
              title="Like (L)"
            >
              <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
            </button>
          )}
          <button
            type="button"
            className="mp__expand"
            onClick={onOpenQueue}
            aria-label={`Open Queue (${queueCount} upcoming)`}
            title={`Queue (${queueCount})`}
          >
            <ListMusic size={15} />
          </button>
          <Volume />
          <button type="button" className="mp__expand" onClick={onOpen} disabled={!t} aria-label="Expand Now Playing">
            <Maximize2 size={15} />
          </button>
        </div>

        {t && <HairlineProgress />}
      </div>
    </div>
  )
}
