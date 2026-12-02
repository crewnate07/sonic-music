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
import { fetchRadioTracks, type RadioVibe } from '../services/radioService'
import {
  exportTasteMemorySnapshot,
  getCooldownArtists,
  mergeTasteMemorySnapshot,
  recordTrackCompleted,
  recordTrackFastSkip,
  recordTrackHeard,
} from '../services/tasteMemory'
import {
  buildCloudQueueSnapshot,
  getDeviceId,
  pullCloudState,
  pushCloudState,
} from '../services/cloudSync'
import { useAuth } from '../state/AuthContext'
import { TimeProvider, timeStore } from './TimeContext'
import {
  appendUpNextTracks,
  clearPriorityQueue,
  createInitialQueueState,
  enqueueAddToQueue,
  enqueuePlayNext,
  getFlatQueue,
  getImmediateNextTrack,
  getRemainingCount,
  movePriorityItem,
  moveUpNextItem,
  patchTrackYouTubeId,
  playTrackInQueue,
  recordListenedTrack,
  recordSkipSignal,
  removeFromAnyQueue,
  removeFromPriority,
  removeFromUpNext,
  replaceUpNextTracks,
  reshuffleUpNextState,
  savePersistedQueue,
  stepNextTrack,
  stepPrevTrack,
  toggleShuffleState,
  type QueueState,
  type Repeat,
} from './queueEngine'

export type ActiveSource = 'idle' | 'youtube' | 'full-audio' | 'preview'

interface Ctx {
  track?: Track
  /** Flattened queue [current, ...priorityQueue, ...upNextQueue] for compatibility */
  queue: Track[]
  priorityQueue: Track[]
  upNextQueue: Track[]
  playing: boolean
  loading: boolean
  error?: string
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
  cloudSyncStatus: 'off' | 'idle' | 'syncing' | 'synced'
  syncQueueNow(): Promise<void>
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
  addToQueue(t: Track): void
  isManuallyQueued(trackId: string): boolean
  movePriority(index: number, dir: -1 | 1): void
  moveUpNext(index: number, dir: -1 | 1): void
  removeFromQueue(trackId: string): void
  removePriority(trackId: string): void
  removeUpNext(trackId: string): void
  clearManualQueue(): void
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
const MAX_CONSECUTIVE_ERRORS = 3

export function PlayerProvider({ children }: { children: ReactNode }) {
  const auth = useAuth()
  const [qState, setQState] = useState<QueueState>(createInitialQueueState)
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'off' | 'idle' | 'syncing' | 'synced'>('off')
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [volume, setVol] = useState(() => Number(localStorage.getItem('sonic:vol') ?? 0.8))
  const [muted, setMuted] = useState(false)
  const [radioVibe, setRadioVibeState] = useState<RadioVibe>('all')
  const [radioLoading, setRadioLoading] = useState(false)
  const [radioReason, setRadioReason] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number>()

  const [activeSource, setActiveSource] = useState<ActiveSource>('idle')
  const [youtubeVideoId, setYoutubeVideoId] = useState<string>()
  const [playbackMode, setPlaybackModeState] = useState<PlaybackMode>(getPlaybackMode)
  const [hasYouTubeKey, setHasYouTubeKey] = useState<boolean>(() => Boolean(getYouTubeApiKey()))
  const [videoExpanded, setVideoExpanded] = useState(false)

  const qStateRef = useRef(qState)
  qStateRef.current = qState

  const radioVibeRef = useRef<RadioVibe>(radioVibe)
  radioVibeRef.current = radioVibe

  const radioAbortRef = useRef<AbortController | null>(null)
  const radioInFlightRef = useRef(false)
  const consecutiveErrorsRef = useRef(0)
  const markedListenedIdRef = useRef<string | null>(null)
  const markedHeardIdRef = useRef<string | null>(null)
  const markedCompletedIdRef = useRef<string | null>(null)
  const cloudEnabledRef = useRef(false)
  const lastCloudTsRef = useRef(0)
  const suppressNextPushRef = useRef(false)
  const cloudHydratedRef = useRef(false)
  const cloudPushTimerRef = useRef<number>()

  const ytHostRef = useRef<HTMLDivElement>(null)
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null)
  const ytCandidatesRef = useRef<string[]>([])
  const ytIndexRef = useRef(0)
  const loadAbortRef = useRef<AbortController | null>(null)
  const loadTokenRef = useRef(0)
  const activeSourceRef = useRef<ActiveSource>('idle')
  activeSourceRef.current = activeSource
  const volumeRef = useRef(volume)
  volumeRef.current = volume
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const playingRef = useRef(playing)
  playingRef.current = playing

  // Persist queue & active track to localStorage whenever queue state changes
  useEffect(() => {
    savePersistedQueue(qState)
  }, [qState])

  // Cross-device encrypted cloud pull (on sign-in, tab focus, or manual pull)
  const syncQueueNow = useCallback(async () => {
    if (!auth.user) return
    setCloudSyncStatus('syncing')
    const res = await pullCloudState()
    cloudEnabledRef.current = res.enabled
    if (!res.enabled) {
      setCloudSyncStatus('off')
      return
    }
    const remote = res.state
    if (remote && remote.updatedAt > lastCloudTsRef.current) {
      lastCloudTsRef.current = remote.updatedAt
      if (remote.tasteMemory) mergeTasteMemorySnapshot(remote.tasteMemory)
      // Apply remote queue only if it came from a different device (or on initial hydration)
      if (remote.queue && (remote.deviceId !== getDeviceId() || !cloudHydratedRef.current)) {
        suppressNextPushRef.current = true
        setQState(prev => ({
          ...prev,
          current: remote.queue.current ?? prev.current,
          priorityQueue: Array.isArray(remote.queue.priorityQueue) ? remote.queue.priorityQueue : prev.priorityQueue,
          upNextQueue: Array.isArray(remote.queue.upNextQueue) ? remote.queue.upNextQueue : prev.upNextQueue,
          originalUpNext: Array.isArray(remote.queue.originalUpNext) ? remote.queue.originalUpNext : prev.originalUpNext,
          shuffle: typeof remote.queue.shuffle === 'boolean' ? remote.queue.shuffle : prev.shuffle,
          repeat: remote.queue.repeat ?? prev.repeat,
          autoplay: typeof remote.queue.autoplay === 'boolean' ? remote.queue.autoplay : prev.autoplay,
        }))
        if (remote.queue.current && !playingRef.current) {
          timeStore.setDuration(remote.queue.current.duration || 0)
        }
      }
    }
    cloudHydratedRef.current = true
    setCloudSyncStatus('synced')
  }, [auth.user])

  // Auto-pull on sign-in & whenever user switches back to tab on HP/Laptop
  useEffect(() => {
    if (!auth.user) {
      cloudEnabledRef.current = false
      cloudHydratedRef.current = false
      setCloudSyncStatus('off')
      return
    }
    void syncQueueNow()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncQueueNow()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [auth.user, syncQueueNow])

  // Debounced encrypted push to cloud whenever local queue mutates while signed in
  useEffect(() => {
    if (!auth.user || !cloudEnabledRef.current || !cloudHydratedRef.current) return
    if (suppressNextPushRef.current) {
      suppressNextPushRef.current = false
      return
    }
    window.clearTimeout(cloudPushTimerRef.current)
    cloudPushTimerRef.current = window.setTimeout(() => {
      const ts = Date.now()
      lastCloudTsRef.current = ts
      setCloudSyncStatus('syncing')
      void pushCloudState({
        deviceId: getDeviceId(),
        updatedAt: ts,
        queue: buildCloudQueueSnapshot(qStateRef.current),
        tasteMemory: exportTasteMemorySnapshot(),
      }).then(r => {
        if (!r.enabled) {
          cloudEnabledRef.current = false
          setCloudSyncStatus('off')
        } else {
          setCloudSyncStatus(r.ok ? 'synced' : 'idle')
        }
      })
    }, 1500)
    return () => window.clearTimeout(cloudPushTimerRef.current)
  }, [
    auth.user,
    qState.current,
    qState.priorityQueue,
    qState.upNextQueue,
    qState.shuffle,
    qState.repeat,
    qState.autoplay,
  ])

  // Sync restored track duration into timeStore on cold boot
  useEffect(() => {
    if (qState.current && timeStore.getDuration() === 0 && qState.current.duration > 0) {
      timeStore.setDuration(qState.current.duration)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200)
  }, [])

  const refreshYouTubeConfig = useCallback(() => {
    setHasYouTubeKey(Boolean(getYouTubeApiKey()))
  }, [])

  const setPlaybackMode = useCallback((m: PlaybackMode) => {
    setPlaybackModeState(m)
    savePlaybackMode(m)
  }, [])

  const setAutoplay = useCallback((v: boolean) => {
    setQState(prev => ({ ...prev, autoplay: v }))
  }, [])

  const stopYouTube = useCallback(() => {
    try { ytPlayerRef.current?.pauseVideo() } catch { /* ignore */ }
  }, [])

  const stepRef = useRef<(dir: 1 | -1, auto?: boolean) => void>(() => {})

  const handleStreamFailure = useCallback(
    (msg: string) => {
      setError(msg)
      setLoading(false)
      setPlaying(false)
      const remaining = getRemainingCount(qStateRef.current)
      if (remaining > 0 && consecutiveErrorsRef.current < MAX_CONSECUTIVE_ERRORS) {
        consecutiveErrorsRef.current += 1
        showToast('Stream unavailable · skipping to next')
        window.setTimeout(() => stepRef.current(1, true), 450)
      }
    },
    [showToast],
  )

  const playHtmlAudio = useCallback(
    (t: Track, kind: 'full-audio' | 'preview') => {
      stopYouTube()
      setActiveSource(kind)
      setYoutubeVideoId(undefined)
      setError(undefined)
      timeStore.reset(t.duration || 0)
      if (!t.src) {
        handleStreamFailure('Audio stream unavailable')
        return
      }
      setLoading(true)
      audioEl.src = t.src
      audioEl.play().catch(e => {
        if (e.name !== 'AbortError') {
          handleStreamFailure('Could not start playback')
        }
      })
    },
    [stopYouTube, handleStreamFailure],
  )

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
        timeStore.reset(fallbackTrack.duration || 0)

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
                consecutiveErrorsRef.current = 0
                setPlaying(true)
                setLoading(false)
                setError(undefined)
                const d = e.target.getDuration()
                if (isFinite(d) && d > 0) timeStore.setDuration(d)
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
              } else if (qStateRef.current.current) {
                playHtmlAudio(qStateRef.current.current, 'preview')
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

  /** Fetches radio / bridge tracks (metadata-only, lazy YouTube resolution) and populates upNextQueue. */
  const fillRadioQueue = useCallback(
    async (seed: Track, vibe: RadioVibe, replaceUpcoming: boolean) => {
      if (!replaceUpcoming && radioInFlightRef.current) return
      radioAbortRef.current?.abort()
      const ac = new AbortController()
      radioAbortRef.current = ac
      radioInFlightRef.current = true
      setRadioLoading(true)

      try {
        const snapshot = qStateRef.current
        const exclude = replaceUpcoming
          ? [seed, ...snapshot.priorityQueue, ...snapshot.history.slice(-10)]
          : [seed, ...snapshot.priorityQueue, ...snapshot.upNextQueue, ...snapshot.history.slice(-10)]
        const cooldownTracks = getCooldownArtists().map(artist => ({ title: '', artist }))
        const skippedTracks = [
          ...snapshot.skippedSignals.map(s => ({ title: s.title, artist: s.artist })),
          ...cooldownTracks,
        ]
        const recentHistory = snapshot.listenedHistory
          .filter(t => t.id !== seed.id)
          .slice(-5)
          .map(t => ({ title: t.title, artist: t.artist }))

        const { tracks: fresh, reason } = await fetchRadioTracks(
          seed,
          vibe,
          exclude,
          skippedTracks,
          recentHistory,
          ac.signal,
        )
        if (ac.signal.aborted) return
        if (reason) setRadioReason(reason)
        if (fresh.length === 0) return

        setQState(prev =>
          replaceUpcoming ? replaceUpNextTracks(prev, fresh) : appendUpNextTracks(prev, fresh),
        )
      } finally {
        if (radioAbortRef.current === ac) {
          radioInFlightRef.current = false
          setRadioLoading(false)
        }
      }
    },
    [],
  )

  const loadAudioForTrack = useCallback(
    (t: Track) => {
      loadAbortRef.current?.abort()
      const ac = new AbortController()
      loadAbortRef.current = ac
      const token = ++loadTokenRef.current

      setError(undefined)
      timeStore.reset(t.duration || 0)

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
              setQState(prev => patchTrackYouTubeId(prev, t.id, ids[0]))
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

  // Lazy-resolve YouTube ID for ONLY 1 immediate next track after 20s of genuine listening (saves 5x YouTube API quota!)
  const nextTrack = getImmediateNextTrack(qState)
  const nextTrackId = nextTrack?.id
  const nextTrackHasYt = Boolean(nextTrack?.youtubeId)
  const nextTrackIsLocal = Boolean(nextTrack?.isFullStream)
  useEffect(() => {
    if (!nextTrack || nextTrackHasYt || nextTrackIsLocal || !playing) return
    if (playbackMode !== 'auto') return
    const ac = new AbortController()
    const timer = window.setTimeout(() => {
      resolveYouTubeIds(nextTrack, ac.signal)
        .then(ids => {
          if (ac.signal.aborted || !ids[0]) return
          setQState(prev => patchTrackYouTubeId(prev, nextTrack.id, ids[0]))
        })
        .catch(() => { /* ignore background prefetch error */ })
    }, 20_000)
    return () => {
      window.clearTimeout(timer)
      ac.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextTrackId, nextTrackHasYt, nextTrackIsLocal, playbackMode, playing])

  // Auto-prefetch radio/bridge when remaining tracks <= 2 and Autoplay is ON
  const remainingCount = getRemainingCount(qState)
  const currentTrack = qState.current
  useEffect(() => {
    if (!currentTrack || !qState.autoplay || currentTrack.isFullStream) return
    if (remainingCount <= 2) {
      fillRadioQueue(currentTrack, radioVibeRef.current, false)
    }
  }, [currentTrack, remainingCount, qState.autoplay, fillRadioQueue])

  const loadMoreRadio = useCallback(() => {
    const cur = qStateRef.current.current
    if (!cur || cur.isFullStream) return
    fillRadioQueue(cur, radioVibeRef.current, false)
  }, [fillRadioQueue])

  const step = useCallback(
    (dir: 1 | -1, auto = false) => {
      const snap = qStateRef.current
      if (!snap.current) return

      if (dir === 1) {
        const { state: nextState, next, needsRefill } = stepNextTrack(snap, auto)
        if (next) {
          qStateRef.current = nextState
          setQState(nextState)
          loadAudioForTrack(next)
        } else if (needsRefill) {
          fillRadioQueue(snap.current, radioVibeRef.current, false)
        } else {
          setPlaying(false)
        }
      } else {
        const { state: prevState, prev } = stepPrevTrack(snap)
        if (prev) {
          qStateRef.current = prevState
          setQState(prevState)
          loadAudioForTrack(prev)
        }
      }
    },
    [loadAudioForTrack, fillRadioQueue],
  )
  stepRef.current = step

  const toggleShuffle = useCallback(() => {
    setQState(prev => toggleShuffleState(prev))
  }, [])

  const reshuffleUpcoming = useCallback(() => {
    setQState(prev => reshuffleUpNextState(prev))
    showToast('Reshuffled Up Next')
  }, [showToast])

  const startRadio = useCallback(
    (seed: Track, vibe: RadioVibe = 'all') => {
      consecutiveErrorsRef.current = 0
      setRadioVibeState(vibe)
      setQState(prev => ({
        ...playTrackInQueue(prev, seed),
        autoplay: true,
        shuffle: true,
        upNextQueue: [],
        originalUpNext: [],
      }))
      loadAudioForTrack(seed)
      fillRadioQueue(seed, vibe, true)
    },
    [loadAudioForTrack, fillRadioQueue],
  )

  const setRadioVibe = useCallback(
    (vibe: RadioVibe) => {
      setRadioVibeState(vibe)
      const cur = qStateRef.current.current
      if (!cur) return
      setQState(prev => ({ ...prev, autoplay: true }))
      fillRadioQueue(cur, vibe, true)
    },
    [fillRadioQueue],
  )

  const playNext = useCallback(
    (t: Track) => {
      const cur = qStateRef.current.current
      if (!cur) {
        setQState(prev => playTrackInQueue(prev, t))
        loadAudioForTrack(t)
        return
      }
      if (cur.id === t.id) {
        showToast('Already playing')
        return
      }
      setQState(prev => enqueuePlayNext(prev, t))
      showToast(`Playing next · ${t.title}`)
    },
    [loadAudioForTrack, showToast],
  )

  const addToQueue = useCallback(
    (t: Track) => {
      const cur = qStateRef.current.current
      if (!cur) {
        setQState(prev => playTrackInQueue(prev, t))
        loadAudioForTrack(t)
        return
      }
      if (cur.id === t.id) {
        showToast('Already playing')
        return
      }
      setQState(prev => enqueueAddToQueue(prev, t))
      showToast(`Added to queue · ${t.title}`)
    },
    [loadAudioForTrack, showToast],
  )

  const priorityIdSet = useMemo(() => new Set(qState.priorityQueue.map(t => t.id)), [qState.priorityQueue])
  const isManuallyQueued = useCallback((id: string) => priorityIdSet.has(id), [priorityIdSet])

  const movePriority = useCallback((index: number, dir: -1 | 1) => {
    setQState(prev => movePriorityItem(prev, index, dir))
  }, [])

  const moveUpNext = useCallback((index: number, dir: -1 | 1) => {
    setQState(prev => moveUpNextItem(prev, index, dir))
  }, [])

  const removeFromQueue = useCallback((trackId: string) => {
    setQState(prev => removeFromAnyQueue(prev, trackId))
  }, [])

  const removePriority = useCallback((trackId: string) => {
    setQState(prev => removeFromPriority(prev, trackId))
  }, [])

  const removeUpNext = useCallback((trackId: string) => {
    setQState(prev => removeFromUpNext(prev, trackId))
  }, [])

  const clearManualQueue = useCallback(() => {
    setQState(prev => clearPriorityQueue(prev))
    showToast('Cleared manual queue')
  }, [showToast])

  // HTML5 Audio listeners
  useEffect(() => {
    const a = audioEl
    const guard = (fn: () => void) => () => {
      if (activeSourceRef.current === 'youtube') return
      fn()
    }
    const on: [string, () => void][] = [
      ['play', guard(() => { consecutiveErrorsRef.current = 0; setPlaying(true) })],
      ['pause', guard(() => setPlaying(false))],
      ['waiting', guard(() => setLoading(true))],
      ['canplay', guard(() => setLoading(false))],
      ['playing', guard(() => { consecutiveErrorsRef.current = 0; setLoading(false) })],
      ['timeupdate', guard(() => timeStore.setTime(a.currentTime))],
      ['loadedmetadata', guard(() => { if (isFinite(a.duration)) timeStore.setDuration(a.duration) })],
      ['ended', guard(() => stepRef.current(1, true))],
      ['error', guard(() => handleStreamFailure('Audio failed to load'))],
    ]
    on.forEach(([e, f]) => a.addEventListener(e, f))
    return () => on.forEach(([e, f]) => a.removeEventListener(e, f))
  }, [handleStreamFailure])

  // Poll YouTube IFrame Player time cleanly into isolated TimeStore (~250ms, zero PlayerContext re-render!)
  useEffect(() => {
    if (activeSource !== 'youtube' || !playing) return
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current
      if (!p) return
      try {
        const cur = p.getCurrentTime()
        const dur = p.getDuration()
        if (isFinite(cur)) timeStore.setTime(cur)
        if (isFinite(dur) && dur > 0) timeStore.setDuration(dur)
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
    if (!('mediaSession' in navigator) || !currentTrack) return
    const ms = navigator.mediaSession
    try {
      ms.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'Sonic',
        artwork: currentTrack.artwork
          ? [
              { src: currentTrack.artwork, sizes: '512x512', type: 'image/jpeg' },
              { src: currentTrack.thumb || currentTrack.artwork, sizes: '192x192', type: 'image/jpeg' },
            ]
          : [],
      })
    } catch {
      /* ignore metadata errors */
    }
  }, [currentTrack])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.playbackState = playing ? 'playing' : currentTrack ? 'paused' : 'none'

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
      timeStore.setTime(details.seekTime, true)
    })
    safeHandler('seekbackward', details => {
      const target = Math.max(0, timeStore.getTime() - (details.seekOffset || 10))
      if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.seekTo(target, true)
      else if (isFinite(audioEl.duration)) audioEl.currentTime = target
      timeStore.setTime(target, true)
    })
    safeHandler('seekforward', details => {
      const target = Math.min(timeStore.getDuration() || 0, timeStore.getTime() + (details.seekOffset || 10))
      if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.seekTo(target, true)
      else if (isFinite(audioEl.duration)) audioEl.currentTime = target
      timeStore.setTime(target, true)
    })
  }, [playing, currentTrack])

  // Record implicit Taste Memory signals cleanly via timeStore (zero re-render on ticks!)
  useEffect(() => {
    return timeStore.subscribe(({ time, duration }) => {
      const cur = qStateRef.current.current
      if (!cur) return
      if (time >= 15 && markedListenedIdRef.current !== cur.id) {
        markedListenedIdRef.current = cur.id
        setQState(prev => recordListenedTrack(prev, cur))
      }
      if (time >= 20 && markedHeardIdRef.current !== cur.id) {
        markedHeardIdRef.current = cur.id
        recordTrackHeard(cur)
      }
      if (duration > 30 && time >= duration * 0.8 && markedCompletedIdRef.current !== cur.id) {
        markedCompletedIdRef.current = cur.id
        recordTrackCompleted(cur)
      }
    })
  }, [])

  // Subscribe MediaSession positionState directly to timeStore (no React re-render!)
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    return timeStore.subscribe(({ time, duration }) => {
      if (!duration || !isFinite(duration)) return
      try {
        navigator.mediaSession.setPositionState({
          duration,
          playbackRate: 1,
          position: Math.min(duration, Math.max(0, time)),
        })
      } catch {
        /* ignore invalid position states */
      }
    })
  }, [])

  const flatQueue = useMemo(() => getFlatQueue(qState), [qState])

  const value = useMemo<Ctx>(
    () => ({
      track: qState.current ?? undefined,
      queue: flatQueue,
      priorityQueue: qState.priorityQueue,
      upNextQueue: qState.upNextQueue,
      playing,
      loading,
      error,
      volume,
      muted,
      shuffle: qState.shuffle,
      repeat: qState.repeat,
      autoplay: qState.autoplay,
      radioVibe,
      radioLoading,
      radioReason,
      activeSource,
      youtubeVideoId,
      playbackMode,
      hasYouTubeKey,
      videoExpanded,
      cloudSyncStatus,
      syncQueueNow,
      setPlaybackMode,
      setVideoExpanded,
      refreshYouTubeConfig,
      play: (t, q) => {
        consecutiveErrorsRef.current = 0
        setQState(prev => playTrackInQueue(prev, t, q))
        loadAudioForTrack(t)
      },
      startRadio,
      setAutoplay,
      setRadioVibe,
      loadMoreRadio,
      reshuffleUpcoming,
      playNext,
      addToQueue,
      isManuallyQueued,
      movePriority,
      moveUpNext,
      removeFromQueue,
      removePriority,
      removeUpNext,
      clearManualQueue,
      toggle: () => {
        const cur = qStateRef.current.current
        if (!cur) return
        // If restored from localStorage and engine is idle, load & play it immediately
        if (activeSourceRef.current === 'idle') {
          loadAudioForTrack(cur)
          return
        }
        if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) {
          if (playingRef.current) ytPlayerRef.current.pauseVideo()
          else ytPlayerRef.current.playVideo()
          return
        }
        if (audioEl.paused) audioEl.play().catch(() => {})
        else audioEl.pause()
      },
      next: () => {
        // Record <15s manual skip as skippedSignal; if >= 2 skips in session, trigger silent Vibe Rescue!
        const cur = qStateRef.current.current
        const elapsed = timeStore.getTime()
        const dur = timeStore.getDuration()
        let shouldRescue = false
        if (cur && elapsed > 0.5 && elapsed < 15 && (dur > 45 || dur === 0)) {
          recordTrackFastSkip(cur)
          const updated = recordSkipSignal(qStateRef.current, cur)
          qStateRef.current = updated
          setQState(updated)
          shouldRescue = updated.skippedSignals.length >= 2 && updated.autoplay
        }
        consecutiveErrorsRef.current = 0
        step(1, false)
        if (shouldRescue && qStateRef.current.current && !qStateRef.current.current.isFullStream) {
          void fillRadioQueue(qStateRef.current.current, radioVibeRef.current, true)
        }
      },
      prev: () => {
        if (timeStore.getTime() > 3) {
          if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.seekTo(0, true)
          else audioEl.currentTime = 0
          timeStore.setTime(0, true)
        } else {
          consecutiveErrorsRef.current = 0
          step(-1, false)
        }
      },
      seek: s => {
        if (activeSourceRef.current === 'youtube' && ytPlayerRef.current) {
          ytPlayerRef.current.seekTo(s, true)
          timeStore.setTime(s, true)
        } else if (isFinite(audioEl.duration)) {
          audioEl.currentTime = s
          timeStore.setTime(s, true)
        }
      },
      setVolume: v => {
        setMuted(false)
        setVol(v)
      },
      toggleMute: () => setMuted(m => !m),
      toggleShuffle,
      cycleRepeat: () =>
        setQState(prev => ({
          ...prev,
          repeat: prev.repeat === 'off' ? 'all' : prev.repeat === 'all' ? 'one' : 'off',
        })),
    }),
    [
      qState.current,
      qState.priorityQueue,
      qState.upNextQueue,
      qState.shuffle,
      qState.repeat,
      qState.autoplay,
      flatQueue,
      playing,
      loading,
      error,
      volume,
      muted,
      radioVibe,
      radioLoading,
      radioReason,
      activeSource,
      youtubeVideoId,
      playbackMode,
      hasYouTubeKey,
      videoExpanded,
      cloudSyncStatus,
      syncQueueNow,
      setPlaybackMode,
      refreshYouTubeConfig,
      loadAudioForTrack,
      startRadio,
      setAutoplay,
      setRadioVibe,
      loadMoreRadio,
      reshuffleUpcoming,
      playNext,
      addToQueue,
      isManuallyQueued,
      movePriority,
      moveUpNext,
      removeFromQueue,
      removePriority,
      removeUpNext,
      clearManualQueue,
      step,
      toggleShuffle,
    ],
  )

  return (
    <C.Provider value={value}>
      <TimeProvider>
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
              aria-label="Minimize music video"
              onClick={() => setVideoExpanded(false)}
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
      </TimeProvider>
    </C.Provider>
  )
}
