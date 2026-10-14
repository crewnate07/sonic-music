import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Track } from '../types'

type Repeat = 'off' | 'all' | 'one'
interface Ctx {
  track?: Track; queue: Track[]; playing: boolean; loading: boolean; error?: string
  time: number; duration: number; volume: number; muted: boolean; shuffle: boolean; repeat: Repeat
  play(t: Track, q?: Track[]): void; toggle(): void; next(): void; prev(): void; seek(s: number): void
  setVolume(v: number): void; toggleMute(): void; toggleShuffle(): void; cycleRepeat(): void
}
const C = createContext<Ctx>(null as never)
export const usePlayer = () => useContext(C)
const audioEl = new Audio() // satu instance bersama, hidup di luar siklus render halaman

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Track[]>([])
  const [track, setTrack] = useState<Track>()
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVol] = useState(() => Number(localStorage.getItem('sonic:vol') ?? 0.8))
  const [muted, setMuted] = useState(false)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState<Repeat>('off')

  const load = useCallback((t: Track) => {
    setTrack(t); setError(undefined); setTime(0)
    if (!t.src) { setError('Sumber audio tidak tersedia'); setPlaying(false); return }
    setLoading(true); audioEl.src = t.src
    audioEl.play().catch(e => { if (e.name !== 'AbortError') { setError('Audio gagal diputar'); setPlaying(false); setLoading(false) } })
  }, [])

  const step = useCallback((dir: 1 | -1, auto = false) => {
    if (!track || !queue.length) return
    const i = queue.findIndex(t => t.id === track.id)
    if (auto && repeat === 'one') return load(track)
    let n = shuffle && queue.length > 1 ? (i + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length : i + dir
    if (n >= queue.length) { if (repeat === 'all' || !auto) n = 0; else return setPlaying(false) }
    if (n < 0) n = queue.length - 1
    load(queue[n])
  }, [track, queue, repeat, shuffle, load])

  const stepRef = useRef(step); stepRef.current = step
  useEffect(() => {
    const a = audioEl
    const on: [string, () => void][] = [
      ['play', () => setPlaying(true)], ['pause', () => setPlaying(false)],
      ['waiting', () => setLoading(true)], ['canplay', () => setLoading(false)], ['playing', () => setLoading(false)],
      ['timeupdate', () => setTime(a.currentTime)], ['loadedmetadata', () => setDuration(a.duration)],
      ['ended', () => stepRef.current(1, true)],
      ['error', () => { setError('Audio gagal dimuat'); setLoading(false); setPlaying(false) }],
    ]
    on.forEach(([e, f]) => a.addEventListener(e, f))
    return () => on.forEach(([e, f]) => a.removeEventListener(e, f))
  }, [])
  useEffect(() => { audioEl.volume = volume; audioEl.muted = muted; localStorage.setItem('sonic:vol', String(volume)) }, [volume, muted])

  const value = useMemo<Ctx>(() => ({
    track, queue, playing, loading, error, time, duration: duration || track?.duration || 0, volume, muted, shuffle, repeat,
    play: (t, q) => { if (q) setQueue(q); else if (!queue.some(x => x.id === t.id)) setQueue(p => [...p, t]); load(t) },
    toggle: () => { if (!track) return; if (error) return load(track); audioEl.paused ? audioEl.play().catch(() => setError('Audio gagal diputar')) : audioEl.pause() },
    next: () => step(1), prev: () => { if (audioEl.currentTime > 3) audioEl.currentTime = 0; else step(-1) },
    seek: s => { audioEl.currentTime = s; setTime(s) },
    setVolume: v => { setVol(v); setMuted(false) }, toggleMute: () => setMuted(m => !m),
    toggleShuffle: () => setShuffle(s => !s), cycleRepeat: () => setRepeat(r => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
  }), [track, queue, playing, loading, error, time, duration, volume, muted, shuffle, repeat, load, step])

  return <C.Provider value={value}>{children}</C.Provider>
}
