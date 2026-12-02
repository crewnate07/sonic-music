import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export interface TimeState {
  time: number
  duration: number
}

type Listener = (state: TimeState) => void

/**
 * Isolated playback-clock store with ~250ms rAF throttling.
 * Keeps high-frequency currentTime updates completely out of PlayerContext so
 * Home, Search, Sidebar, and TrackRow lists never re-render while audio plays.
 */
class PlaybackTimeStore {
  private state: TimeState = { time: 0, duration: 0 }
  private listeners = new Set<Listener>()
  private lastEmit = 0
  private rafId = 0
  private pending = false

  getSnapshot(): TimeState {
    return this.state
  }

  getTime(): number {
    return this.state.time
  }

  getDuration(): number {
    return this.state.duration
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  private flush = () => {
    this.rafId = 0
    this.pending = false
    this.lastEmit = performance.now()
    const snap = { ...this.state }
    for (const fn of this.listeners) fn(snap)
  }

  private scheduleEmit(immediate = false) {
    if (immediate) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId)
        this.rafId = 0
      }
      this.flush()
      return
    }
    const elapsed = performance.now() - this.lastEmit
    if (elapsed >= 240) {
      if (!this.rafId) {
        this.rafId = requestAnimationFrame(this.flush)
      }
      return
    }
    if (!this.pending) {
      this.pending = true
      window.setTimeout(() => {
        if (!this.pending) return
        if (!this.rafId) this.rafId = requestAnimationFrame(this.flush)
      }, Math.max(16, 250 - elapsed))
    }
  }

  setTime(time: number, immediate = false) {
    const safe = isFinite(time) && time >= 0 ? time : 0
    if (Math.abs(safe - this.state.time) < 0.05 && !immediate) return
    this.state = { ...this.state, time: safe }
    this.scheduleEmit(immediate)
  }

  setDuration(duration: number, immediate = true) {
    const safe = isFinite(duration) && duration > 0 ? duration : 0
    if (Math.abs(safe - this.state.duration) < 0.1) return
    this.state = { ...this.state, duration: safe }
    this.scheduleEmit(immediate)
  }

  reset(duration = 0) {
    this.state = { time: 0, duration: isFinite(duration) && duration > 0 ? duration : 0 }
    this.scheduleEmit(true)
  }
}

export const timeStore = new PlaybackTimeStore()

const TimeCtx = createContext<TimeState>({ time: 0, duration: 0 })

export function TimeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TimeState>(() => timeStore.getSnapshot())

  useEffect(() => {
    setState(timeStore.getSnapshot())
    return timeStore.subscribe(setState)
  }, [])

  return <TimeCtx.Provider value={state}>{children}</TimeCtx.Provider>
}

/** Subscribe ONLY from seek bars, progress hairlines, and synced lyrics. */
export const useTime = () => useContext(TimeCtx)
