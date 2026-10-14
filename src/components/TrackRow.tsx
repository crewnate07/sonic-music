import { Pause, Play } from 'lucide-react'
import type { Track } from '../types'
import { usePlayer } from '../audio/PlayerContext'
import { coverArt, fmt, grad } from '../lib'

export function Cover({ hue, title, className = '', artwork }: { hue: number; title?: string; className?: string; artwork?: string }) {
  return artwork 
    ? <img src={artwork} alt="" aria-hidden draggable={false} className={`shrink-0 select-none rounded-lg object-cover shadow-lg ${className}`} />
    : <img src={coverArt(hue, title)} alt="" aria-hidden draggable={false} className={`shrink-0 select-none rounded-lg object-cover shadow-lg ${className}`} style={{ background: grad(hue) }} />
}

export default function TrackRow({ t, list, n }: { t: Track; list: Track[]; n: number }) {
  const p = usePlayer(); const active = p.track?.id === t.id
  return (
    <button onClick={() => (active ? p.toggle() : p.play(t, list))}
      className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-white/[.07] ${active ? 'bg-white/[.1]' : ''}`}>
      <span className="w-5 text-center text-sm text-white/40 group-hover:hidden">{n}</span>
      <span className="hidden w-5 group-hover:block">{active && p.playing ? <Pause size={16} /> : <Play size={16} />}</span>
      <Cover hue={t.hue} title={t.title} artwork={t.artwork} className="h-11 w-11" />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-medium ${active ? 'text-volt' : ''}`}>{t.title}</p>
        <p className="truncate text-xs text-white/50">{t.artist}</p>
      </div>
      {t.version !== 'original' && <span className="rounded-full border border-accent/50 bg-accent/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-accent">{t.version}</span>}
      <span className="w-10 text-right text-xs tabular-nums text-white/50">{fmt(t.duration)}</span>
    </button>
  )
}
