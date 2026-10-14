import type { CSSProperties } from 'react'
import { ChevronUp, Loader2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { usePlayer } from '../audio/PlayerContext'
import { Cover } from './TrackRow'
import { fmt } from '../lib'

const fill = (v: number, max: number) => ({ '--p': `${Math.min(100, Math.max(0, (v / (max || 1)) * 100))}%` }) as CSSProperties

export const Seek = () => {
  const p = usePlayer()
  return (
    <div className="flex w-full items-center gap-2 text-[11px] tabular-nums text-white/50">
      <span className="w-9 text-right">{fmt(p.time)}</span>
      <input aria-label="Posisi lagu" type="range" min={0} max={p.duration || 1} step={0.1} value={p.time} disabled={!p.track}
        onChange={e => p.seek(+e.target.value)} style={fill(p.time, p.duration || 1)} className="flex-1" />
      <span className="w-9">{fmt(p.duration)}</span>
    </div>
  )
}

export const Controls = ({ big = false }: { big?: boolean }) => {
  const p = usePlayer(); const b = 'ctl rounded-full p-2 transition hover:bg-white/10 active:scale-90'
  const R = p.repeat === 'one' ? Repeat1 : Repeat
  return (
    <div className="flex items-center gap-1 sm:gap-2">
      <button aria-label="Shuffle" aria-pressed={p.shuffle} onClick={p.toggleShuffle} className={`${b} hidden sm:block ${p.shuffle ? 'text-volt' : 'text-white/60'}`}><Shuffle size={18} /></button>
      <button aria-label="Sebelumnya" onClick={p.prev} className={b}><SkipBack size={20} /></button>
      <button aria-label={p.playing ? 'Jeda' : 'Putar'} onClick={p.toggle} disabled={!p.track} data-playing={p.playing}
        className={`play-btn grid place-items-center rounded-full bg-white text-black transition hover:scale-105 active:scale-95 ${big ? 'h-14 w-14' : 'h-10 w-10'}`}>
        {p.loading ? <Loader2 className="animate-spin" size={20} /> : p.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
      </button>
      <button aria-label="Berikutnya" onClick={p.next} className={b}><SkipForward size={20} /></button>
      <button aria-label={`Repeat: ${p.repeat}`} onClick={p.cycleRepeat} className={`${b} hidden sm:block ${p.repeat !== 'off' ? 'text-volt' : 'text-white/60'}`}><R size={18} /></button>
    </div>
  )
}

export default function PlayerBar({ onOpen }: { onOpen: () => void }) {
  const p = usePlayer(); const t = p.track
  return (
    <footer className="player-shell fixed inset-x-0 bottom-0 z-30 md:left-60">
      <div className="surface-pill player-pill relative mx-auto grid max-w-5xl grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 md:grid-cols-[1fr_1.4fr_1fr]">
        <button onClick={onOpen} disabled={!t} className="flex min-w-0 items-center gap-3 text-left" aria-label="Buka Now Playing">
          {t ? <Cover hue={t.hue} title={t.title} artwork={t.artwork} className="h-12 w-12" /> : <div className="h-12 w-12 rounded-lg bg-white/5" />}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{t?.title ?? 'Belum ada lagu'}</p>
            <p className={`truncate text-xs ${p.error ? 'text-red-400' : 'text-white/50'}`}>{p.error ?? t?.artist ?? 'Pilih lagu untuk mulai'}</p>
          </div>
          {t && <ChevronUp size={16} className="hidden text-white/40 sm:block" />}
        </button>
        <div className="flex flex-col items-center gap-1"><Controls /><div className="hidden w-full md:block"><Seek /></div></div>
        <div className="hidden items-center justify-end gap-2 md:flex">
          <button aria-label="Mute" onClick={p.toggleMute} className="p-1 text-white/70">{p.muted || !p.volume ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
          <input aria-label="Volume" type="range" min={0} max={1} step={0.01} value={p.muted ? 0 : p.volume} onChange={e => p.setVolume(+e.target.value)} style={fill(p.muted ? 0 : p.volume, 1)} className="w-24" />
        </div>
      </div>
    </footer>
  )
}
