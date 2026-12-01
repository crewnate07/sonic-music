import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Tv, X } from 'lucide-react'
import type { Track } from '../types'
import {
  getPlaybackMode,
  getYouTubeApiKey,
  loadYouTubeIframeAPI,
  resolveYouTubeIds,
  savePlaybackMode,
  type PlaybackMode,
  type YTPlayerInstance,
} from '../services/youtubeEngine'
import { fetchRadioTracks, fisherYates, type RadioVibe } from '../services/radioService'

type Repeat = 'off' | 'all' | 'one'
export type ActiveSource = 'idle' | 'youtube' | 'full-audio' | 'preview'

const AUTOPLAY_KEY = 'sonic:autoplay'

const readAutoplay = () => {
  try { return localStorage.getItem(AUTOPLAY_KEY) !== 'off' } catch { return true }
}

interface Ctx {
  track?: Track
  queue: Track[]
  playing: boolean
  loading: boolean
  error?: string
  time: number
  duration: number
  volume: number
  muted: boolean
  shuffle: boolean
  repeat: Repeat
  autoplay: boolean
  radioVibe: RadioVibe
  radioLoading: boolean
  radioReason: string
  activeSource: ActiveSource
  youtubeVideoId?: string
  playbackMode: PlaybackMode
  hasYouTubeKey: boolean
  videoExpanded: boolean
  setPlaybackMode(m: PlaybackMode): void
  setVideoExpanded(v: boolean): void
  refreshYouTubeConfig(): void
  play(t: Track, q?: Track[]): void
  startRadio(seed: Track, vibe?: RadioVibe): void
  setAutoplay(v: boolean): void
  setRadioVibe(vibe: RadioVibe): void
  loadMoreRadio(): void
  reshuffleUpcoming(): void
  playNext(t: Track): void
  isManuallyQueued(trackId: string): boolean
  removeFromQueue(trackId: string): void
  toggle(): void
  next(): void
  prev(): void
  seek(s: number): void
  setVolume(v: number): void
  toggleMute(): void
  toggleShuffle(): void
  cycleRepeat(): void
}

const C = createContext<Ctx>(null as never)
export const usePlayer = () => useContext(C)

const audioEl = new Audio()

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
  const [autoplay, setAutoplayState] = useState<boolean>(readAutoplay)
  const [radioVibe, setRadioVibeState] = useState<RadioVibe>('all')
  const [radioLoading, setRadioLoading] = useState(false)
  const [radioReason, setRadioReason] = useState('')
  const [manualIds, setManualIds] = useState<string[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number>()
  const skippedArtistsRef = useRef<string[]>([])
  const timeRef = useRef(0)
  const durationRef = useRef(0)

  timeRef.current = time
  durationRef.current = duration

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200)
  }, [])

  const [activeSource, setActiveSource] = useState<ActiveSource>('idle')
  const [youtubeVideoId, setYoutubeVideoId] = useState<string>()
  const [playbackMode, setPlaybackModeState] = useState<PlaybackMode>(getPlaybackMode)
  const [hasYouTubeKey, setHasYouTubeKey] = useState<boolean>(() => Boolean(getYouTubeApiKey()))
  const [videoExpanded, setVideoExpanded] = useState(false)

  const originalQueueRef = useRef<Track[]>([])
  const queueRef = useRef<Track[]>([])
  const shuffleRef = useRef(shuffle)
  const autoplayRef = useRef(autoplay)
  const radioVibeRef = useRef<RadioVibe>(radioVibe)
  const radioAbortRef = useRef<AbortController | null>(null)
  const radioInFlightRef = useRef(false)

  const ytHostRef = useRef<HTMLDivElement>(null)
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null)
  const ytCandidatesRef = useRef<string[]>([])
  const ytIndexRef = useRef(0)
  const loadAbortRef = useRef<AbortController | null>(null)
  const loadTokenRef = useRef(0)
  const activeSourceRef = useRef<ActiveSource>('idle')
  const youtubeVideoIdRef = useRef<string | undefined>(undefined)
  const trackRef = useRef<Track | undefined>(undefined)
  const volumeRef = useRef(volume)
  const mutedRef = useRef(muted)

  queueRef.current = queue
  shuffleRef.current = shuffle
  autoplayRef.current = autoplay
  radioVibeRef.current = radioVibe
  activeSourceRef.current = activeSource
  youtubeVideoIdRef.current = youtubeVideoId
  trackRef.current = track
  volumeRef.current = volume
  mutedRef.current = muted

  const refreshYouTubeConfig = useCallback(() => {
    setHasYouTubeKey(Boolean(getYouTubeApiKey()))
  }, [])

  const setPlaybackMode = useCallback((m: PlaybackMode) => {
    setPlaybackModeState(m)
    savePlaybackMode(m)
  }, [])

  const setAutoplay = useCallback((v: boolean) => {
    setAutoplayState(v)
    try { localStorage.setItem(AUTOPLAY_KEY, v ? 'on' : 'off') } catch { /* ignore */ }
  }, [])

  const stopYouTube = useCallback(() => {
    try { ytPlayerRef.current?.pauseVideo() } catch { /* ignore */ }
  }, [])

  const playHtmlAudio = useCallback((t: Track, kind: 'full-audio' | 'preview') => {
    stopYouTube()
    setActiveSource(kind)
    setYoutubeVideoId(undefined)
    setError(undefined)
    setTime(0)
    if (!t.src) {
      setError('Audio stream unavailable')
      setPlaying(false)
      setLoading(false)
      return
    }
    setLoading(true)
    audioEl.src = t.src
    audioEl.play().catch(e => {
      if (e.name !== 'AbortError') {
        setError('Could not start playback')
        setPlaying(false)
        setLoading(false)
      }
    })
  }, [stopYouTube])

  const stepRef = useRef<(dir: 1 | -1, auto?: boolean) => void>(() => {})

  const startYouTubeVideo = useCallback(
    async (videoId: string, fallbackTrack: Track, token: number) => {
      try {
        const YT = await loadYouTubeIframeAPI()
        if (loadTokenRef.current !== token) return

        audioEl.pause()
        audioEl.removeAttribute('src')
        setActiveSource('youtube')
        setYoutubeVideoId(videoId)
        setLoading(true)
        setTime(0)

        const applyVolume = (p: YTPlayerInstance) => {
          p.setVolume(Math.round(volumeRef.current * 100))
          if (mutedRef.current) p.mute()
          else p.unMute()
        }

        if (ytPlayerRef.current) {
          applyVolume(ytPlayerRef.current)
          ytPlayerRef.current.loadVideoById(videoId)
          return
        }

        const host = ytHostRef.current
        if (!host) {
          playHtmlAudio(fallbackTrack, 'preview')
          return
        }

        const mount = document.createElement('div')
        host.innerHTML = ''
        host.appendChild(mount)

        ytPlayerRef.current = new YT.Player(mount, {
          width: '100%',
          height: '100%',
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: e => {
              applyVolume(e.target)
              e.target.playVideo()
            },
            onStateChange: e => {
              if (activeSourceRef.current !== 'youtube') return
              const S = YT.PlayerState
              if (e.data === S.PLAYING) {
                setPlaying(true)
                setLoading(false)
                setError(undefined)
                const d = e.target.getDuration()
                if (isFinite(d) && d > 0) setDuration(d)
              } else if (e.data === S.PAUSED) {
                setPlaying(false)
                setLoading(false)
              } else if (e.data === S.BUFFERING) {
                setLoading(true)
              } else if (e.data === S.ENDED) {
                stepRef.current(1, true)
              }
            },
            onError: () => {
              if (activeSourceRef.current !== 'youtube') return
              const nextIdx = ytIndexRef.current + 1
              if (nextIdx < ytCandidatesRef.current.length && ytPlayerRef.current) {
                ytIndexRef.current = nextIdx
                const nextId = ytCandidatesRef.current[nextIdx]
                setYoutubeVideoId(nextId)
                ytPlayerRef.current.loadVideoById(nextId)
              } else if (trackRef.current) {
                playHtmlAudio(trackRef.current, 'preview')
              }
            },
          },
        })
      } catch {
        if (loadTokenRef.current === token) {
          playHtmlAudio(fallbackTrack, 'preview')
        }
      }
    },
    [playHtmlAudio],
  )

  /** Fetches YouTube-Music-style radio tracks and either replaces upcoming tracks or appends to the end. */
  const fillRadioQueue = useCallback(
    async (seed: Track, vibe: RadioVibe, replaceUpcoming: boolean) => {
      if (!replaceUpcoming && radioInFlightRef.current) return
      radioAbortRef.current?.abort()
      const ac = new AbortController()
      radioAbortRef.current = ac
      radioInFlightRef.current = true
      setRadioLoading(true)

      try {
        const currentQueue = queueRef.current
        const curIdx = currentQueue.findIndex(x => x.id === seed.id)
        const base = replaceUpcoming
          ? curIdx >= 0
            ? currentQueue.slice(0, curIdx + 1)
            : [seed]
          : currentQueue.length
            ? currentQueue
            : [seed]

        const { tracks: fresh, reason } = await fetchRadioTracks(
          seed,
          vibe,
          base,
          skippedArtistsRef.current,
          ac.signal,
        )
        if (ac.signal.aborted) return
        if (reason) setRadioReason(reason)
        if (fresh.length === 0) return

        setQueue(prev => {
          const idx = prev.findIndex(x => x.id === seed.id)
          const kept = replaceUpcoming
            ? idx >= 0
              ? prev.slice(0, idx + 1)
              : [seed]
            : prev.length
              ? prev
              : [seed]
          const existing = new Set(kept.map(x => x.id))
          const deduped = fresh.filter(x => !existing.has(x.id))
          const nextQ = [...kept, ...deduped]
          originalQueueRef.current = nextQ
          return nextQ
        })
      } finally {
        if (radioAbortRef.current === ac) {
          radioInFlightRef.current = false
          setRadioLoading(false)
        }
      }
    },
    [],
  )

  const load = useCallback(
    (t: Track) => {
      loadAbortRef.current?.abort()
      const ac = new AbortController()
      loadAbortRef.current = ac
      const token = ++loadTokenRef.current

      setTrack(t)
      setManualIds(prev => (prev.includes(t.id) ? prev.filter(id => id !== t.id) : prev))
      setError(undefined)
      setTime(0)
      setDuration(t.duration || 0)

      if (t.isFullStream && t.src) {
        playHtmlAudio(t, 'full-audio')
        return
      }

      const canUseYouTube = playbackMode === 'auto' && (Boolean(t.youtubeId) || Boolean(getYouTubeApiKey()))
      if (canUseYouTube) {
        audioEl.pause()
        setLoading(true)
        resolveYouTubeIds(t, ac.signal)
          .then(ids => {
            if (loadTokenRef.current !== token) return
            if (ids.length > 0) {
              ytCandidatesRef.current = ids
              ytIndexRef.current = 0
              startYouTubeVideo(ids[0], t, token)
            } else {
              playHtmlAudio(t, 'preview')
            }
          })
          .catch(err => {
            if (err?.name === 'AbortError' || loadTokenRef.current !== token) return
            playHtmlAudio(t, 'preview')
          })
        return
      }

      playHtmlAudio(t, 'preview')
    },
    [playbackMode, playHtmlAudio, startYouTubeVideo],
  )

  // Truly infinite queue: auto-replenish whenever Autoplay is ON and <= 5 tracks remain ahead
  useEffect(() => {
    if (!track || !autoplay) return
    const idx = queue.findIndex(x => x.id === track.id)
    const remaining = idx >= 0 ? queue.length - 1 - idx : 0
    if (remaining <= 5 && !track.isFullStream) {
      fillRadioQueue(track, radioVibeRef.current, false)
    }
  }, [track, queue, autoplay, fillRadioQueue])

  const loadMoreRadio = useCallback(() => {
    const cur = trackRef.current
    if (!cur || cur.isFullStream) return
    fillRadioQueue(cur, radioVibeRef.current, false)
  }, [fillRadioQueue])

  const step = useCallback(
    (dir: 1 | -1, auto = false) => {
      const q = queueRef.current
      const cur = trackRef.current
      if (!cur || !q.length) return
      const i = q.findIndex(t => t.id === cur.id)
      if (auto && repeat === 'one') return load(cur)

      let n = i + dir
      if (n >= q.length) {
        if (repeat === 'all' || !auto) {
          n = 0
        } else if (autoplayRef.current) {
          // Trigger radio refill and stay ready
          fillRadioQueue(cur, radioVibeRef.current, false)
          return
        } else {
          setPlaying(false)
          return
        }
      }
      if (n < 0) n = q.length - 1
      load(q[n])
    },
    [repeat, load, fillRadioQueue],
  )
  stepRef.current = step

  /** True Fisher-Yates shuffle on the live queue (keeps current track pinned, shuffles upcoming). */
  const toggleShuffle = useCallback(() => {
    const nextShuffle = !shuffleRef.current
    setShuffle(nextShuffle)

    const cur = trackRef.current
    const q = queueRef.current
    if (!q.length) return

    if (nextShuffle) {
      if (!originalQueueRef.current.length) originalQueueRef.current = q
      if (cur) {
        const idx = q.findIndex(x => x.id === cur.id)
        const history = idx >= 0 ? q.slice(0, idx + 1) : [cur]
        const upcoming = idx >= 0 ? q.slice(idx + 1) : q.filter(x => x.id !== cur.id)
        const rest = upcoming.length >= 2 ? fisherYates(upcoming) : fisherYates(q.filter(x => x.id !== cur.id))
        setQueue(upcoming.length >= 2 ? [...history, ...rest] : [cur, ...rest])
      } else {
        setQueue(fisherYates(q))
      }
    } else if (originalQueueRef.current.length) {
      setQueue(originalQueueRef.current)
    }
  }, [])

  /** Immediately reshuffles all upcoming tracks without leaving Shuffle mode (YouTube Music refresh feel). */
  const reshuffleUpcoming = useCallback(() => {
    const cur = trackRef.current
    const q = queueRef.current
    if (!cur || q.length < 2) return
    setShuffle(true)
    const idx = q.findIndex(x => x.id === cur.id)
    const history = idx >= 0 ? q.slice(0, idx + 1) : [cur]
    const upcoming = idx >= 0 ? q.slice(idx + 1) : q.filter(x => x.id !== cur.id)
    if (upcoming.length > 1) {
      setQueue([...history, ...fisherYates(upcoming)])
    } else {
      setQueue([cur, ...fisherYates(q.filter(x => x.id !== cur.id))])
    }
  }, [])

  /** Starts an endless YouTube-Music-style Radio seeded directly from a track. */
  const startRadio = useCallback(
    (seed: Track, vibe: RadioVibe = 'all') => {
      setRadioVibeState(vibe)
      setAutoplay(true)
      setShuffle(true)
      originalQueueRef.current = [seed]
      setQueue([seed])
      load(seed)
      fillRadioQueue(seed, vibe, true)
    },
    [setAutoplay, load, fillRadioQueue],
  )

  /** Switches Up Next vibe chip live without interrupting the currently playing song. */
  const setRadioVibe = useCallback(
    (vibe: RadioVibe) => {
      setRadioVibeState(vibe)
      const cur = trackRef.current
      if (!cur) return
      setAutoplay(true)
      fillRadioQueue(cur, vibe, true)
    },
    [setAutoplay, fillRadioQueue],
  )

  const playNext = useCallback(
    (t: Track) => {
      const cur = trackRef.current
      if (!cur) {
        originalQueueRef.current = [t]
        setQueue([t])
        load(t)
        return
      }
      if (cur.id === t.id) {
        showToast('Already playing')
        return
      }
      setQueue(prev => {
        const cleaned = prev.filter(x => x.id !== t.id)
        const curIdx = cleaned.findIndex(x => x.id === cur.id)
        const insertAt = curIdx >= 0 ? curIdx + 1 : 0
        const nextQ = [...cleaned.slice(0, insertAt), t, ...cleaned.slice(insertAt)]
        originalQueueRef.current = nextQ
        return nextQ
      })
      setManualIds(prev => (prev.includes(t.id) ? prev : [...prev, t.id]))
      showToast(`Playing next · ${t.title}`)
    },
    [load, showToast],
  )

  const manualSet = useMemo(() => new Set(manualIds), [manualIds])
  const isManuallyQueued = useCallback((id: string) => manualSet.has(id), [manualSet])

  const removeFromQueue = useCallback((trackId: string) => {
    setQueue(prev => prev.filter(t => t.id !== trackId))
    setManualIds(prev => prev.filter(id => id !== trackId))
    originalQueueRef.current = originalQueueRef.current.filter(t => t.id !== trackId)
  }, [])

  // HTML5 Audio listeners
  useEffect(() => {
    const a = audioEl
    const guard = (fn: () => void) => () => {
      if (activeSourceRef.current === 'youtube') return
      fn()
    }
    const on: [string, () => void][] = [
      ['play', guard(() => setPlaying(true))],
      ['pause', guard(() => setPlaying(false))],
      ['waiting', guard(() => setLoading(true))],
      ['canplay', guard(() => setLoading(false))],
      ['playing', guard(() => setLoading(false))],
      ['timeupdate', guard(() => setTime(a.currentTime))],
      ['loadedmetadata', guard(() => { if (isFinite(a.duration)) setDuration(a.duration) })],
      ['ended', guard(() => stepRef.current(1, true))],
      ['error', guard(() => { setError('Audio failed to load'); setLoading(false); setPlaying(false) })],
    ]
    on.forEach(([e, f]) => a.addEventListener(e, f))
    return () => on.forEach(([e, f]) => a.removeEventListener(e, f))
  }, [])

  // Poll YouTube IFrame Player time cleanly while active
  useEffect(() => {
    if (activeSource !== 'youtube' || !playing) return
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current
      if (!p) return
      try {
        const cur = p.getCurrentTime()
        const dur = p.getDuration()
        if (isFinite(cur)) setTime(cur)
        if (isFinite(dur) && dur > 0) setDuration(dur)
      } catch {
        /* ignore */
      }
    }, 250)
    return () => window.clearInterval(id)
  }, [activeSource, playing])

  // Sync volume & mute across both engines
  useEffect(() => {
    audioEl.volume = volume
    audioEl.muted = muted
    try { localStorage.setItem('sonic:vol', String(volume)) } catch { /* ignore */ }
    const yt = ytPlayerRef.current
    if (yt) {
      try {
        yt.setVolume(Math.round(volume * 100))
        if (muted) yt.mute()
        else yt.unMute()
      } catch {
        /* ignore */
      }
    }
  }, [volume, muted])

  // Media Session API — lock-screen artwork, OS media overlay, and headset/keyboard buttons
  useEffect(() => {
    if (!('mediaSession' in navigator) || !track) return
    const ms = navigator.mediaSession
    try {
      ms.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: 'Sonic',
        artwork: track.artwork
          ? [
              { src: track.artwork, sizes: '512x512', type: 'image/jpeg' },
              { src: track.artwork, sizes: '192x192', type: 'image/jpeg' },
            ]
          : [],
      })
    } catch {
      /* ignore metadata errors */
    }
  }, [track])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.playbackState = playing ? 'playing' : track ? 'paused' : 'none'

    const safeHandler = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try { ms.setActionHandler(action, fn) } catch { /* unsupported action */ }
    }

    safeHandler('play', () => {
      if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.playVideo()
      else audioEl.play().catch(() => {})
    })
    safeHandler('pause', () => {
      if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.pauseVideo()
      else audioEl.pause()
    })
    safeHandler('nexttrack', () => stepRef.current(1))
    safeHandler('previoustrack', () => stepRef.current(-1))
    safeHandler('seekto', details => {
      if (details.seekTime === undefined) return
      if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.seekTo(details.seekTime, true)
      else if (isFinite(audioEl.duration)) audioEl.currentTime = details.seekTime
      setTime(details.seekTime)
    })
    safeHandler('seekbackward', details => {
      const target = Math.max(0, time - (details.seekOffset || 10))
      if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.seekTo(target, true)
      else if (isFinite(audioEl.duration)) audioEl.currentTime = target
      setTime(target)
    })
    safeHandler('seekforward', details => {
      const target = Math.min(duration || 0, time + (details.seekOffset || 10))
      if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.seekTo(target, true)
      else if (isFinite(audioEl.duration)) audioEl.currentTime = target
      setTime(target)
    })
  }, [playing, track, time, duration])

  useEffect(() => {
    if (!('mediaSession' in navigator) || !duration || !isFinite(duration)) return
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position: Math.min(duration, Math.max(0, time)),
      })
    } catch {
      /* ignore invalid position states */
    }
  }, [time, duration])

  const value = useMemo<Ctx>(
    () => ({
      track,
      queue,
      playing,
      loading,
      error,
      time,
      duration,
      volume,
      muted,
      shuffle,
      repeat,
      autoplay,
      radioVibe,
      radioLoading,
      radioReason,
      activeSource,
      youtubeVideoId,
      playbackMode,
      hasYouTubeKey,
      videoExpanded,
      setPlaybackMode,
      setVideoExpanded,
      refreshYouTubeConfig,
      play: (t, q) => {
        if (q) {
          originalQueueRef.current = q
          if (shuffleRef.current) {
            const others = fisherYates(q.filter(x => x.id !== t.id))
            setQueue([t, ...others])
          } else {
            setQueue(q)
          }
        } else if (!queueRef.current.some(x => x.id === t.id)) {
          originalQueueRef.current = [t]
          setQueue([t])
        }
        load(t)
      },
      startRadio,
      setAutoplay,
      setRadioVibe,
      loadMoreRadio,
      reshuffleUpcoming,
      playNext,
      isManuallyQueued,
      removeFromQueue,
      toggle: () => {
        if (!track) return
        if (activeSource === 'youtube' && ytPlayerRef.current) {
          if (playing) ytPlayerRef.current.pauseVideo()
          else ytPlayerRef.current.playVideo()
          return
        }
        if (audioEl.paused) audioEl.play().catch(() => {})
        else audioEl.pause()
      },
      next: () => {
        // Skip-aware feedback: quickly skipping a track (<15s) penalizes its artist for this session
        const cur = trackRef.current
        if (cur && timeRef.current > 0.5 && timeRef.current < 15 && durationRef.current > 45) {
          if (!skippedArtistsRef.current.includes(cur.artist)) {
            skippedArtistsRef.current = [...skippedArtistsRef.current.slice(-7), cur.artist]
          }
        }
        step(1)
      },
      prev: () => {
        if (time > 3) {
          if (activeSource === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.seekTo(0, true)
          else audioEl.currentTime = 0
          setTime(0)
        } else {
          step(-1)
        }
      },
      seek: s => {
        if (activeSource === 'youtube' && ytPlayerRef.current) {
          ytPlayerRef.current.seekTo(s, true)
          setTime(s)
        } else if (isFinite(audioEl.duration)) {
          audioEl.currentTime = s
          setTime(s)
        }
      },
      setVolume: v => {
        setMuted(false)
        setVol(v)
      },
      toggleMute: () => setMuted(m => !m),
      toggleShuffle,
      cycleRepeat: () => setRepeat(r => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    }),
    [
      track,
      queue,
      playing,
      loading,
      error,
      time,
      duration,
      volume,
      muted,
      shuffle,
      repeat,
      autoplay,
      radioVibe,
      radioLoading,
      radioReason,
      activeSource,
      youtubeVideoId,
      playbackMode,
      hasYouTubeKey,
      videoExpanded,
      setPlaybackMode,
      refreshYouTubeConfig,
      load,
      startRadio,
      setAutoplay,
      setRadioVibe,
      loadMoreRadio,
      reshuffleUpcoming,
      playNext,
      isManuallyQueued,
      removeFromQueue,
      step,
      toggleShuffle,
    ],
  )

  return (
    <C.Provider value={value}>
      {children}

      {/* Official YouTube IFrame Player host — audio-only by default; toggle via Video button */}
      <div
        className="yt-pip"
        data-active={activeSource === 'youtube' && videoExpanded}
        aria-hidden={!(activeSource === 'youtube' && videoExpanded)}
      >
        <div className="yt-pip__bar">
          <span className="mono">
            <Tv size={12} aria-hidden="true" /> Music Video
          </span>
          <button
            type="button"
            onClick={() => setVideoExpanded(false)}
            aria-label="Hide music video"
            title="Hide video (audio keeps playing)"
          >
            <X size={13} />
          </button>
        </div>
        <div ref={ytHostRef} className="yt-pip__frame" />
      </div>

      {toast && (
        <div className="toast lg-pill" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </C.Provider>
  )
}
