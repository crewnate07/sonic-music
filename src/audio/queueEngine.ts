import type { Track } from '../types'

export type Repeat = 'off' | 'all' | 'one'

export interface SkippedSignal {
  artist: string
  title: string
  ts: number
}

export interface QueueState {
  current: Track | null
  history: Track[]
  /** Tracks genuinely listened to (>= 15s or completed) in this session, never skipped quickly. */
  listenedHistory: Track[]
  /** Manual queue: Play Next prepends to index 0; Add to Queue appends to the end. */
  priorityQueue: Track[]
  /** Context / album / playlist / radio queue. */
  upNextQueue: Track[]
  /** Unshuffled snapshot of upNextQueue for non-destructive shuffle toggle. */
  originalUpNext: Track[]
  shuffle: boolean
  repeat: Repeat
  autoplay: boolean
  /** Tracks manually skipped under 15s in this session to steer future radio recommendations. */
  skippedSignals: SkippedSignal[]
}

const STORAGE_KEY = 'sonic:queue:v2'
const LEGACY_AUTOPLAY_KEY = 'sonic:autoplay'
const MAX_HISTORY = 40
const MAX_SKIPPED = 15

export function fisherYates<T>(items: readonly T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

const isPersistable = (t: Track | null | undefined): t is Track =>
  Boolean(t && t.id && !t.src.startsWith('blob:'))

function dedupeById(tracks: Track[], excludeIds: Set<string>): Track[] {
  const seen = new Set(excludeIds)
  const out: Track[] = []
  for (const t of tracks) {
    if (!t || !t.id || seen.has(t.id)) continue
    seen.add(t.id)
    out.push(t)
  }
  return out
}

export function createInitialQueueState(): QueueState {
  const legacyAutoplay = (() => {
    try { return localStorage.getItem(LEGACY_AUTOPLAY_KEY) !== 'off' } catch { return true }
  })()

  const fallback: QueueState = {
    current: null,
    history: [],
    listenedHistory: [],
    priorityQueue: [],
    upNextQueue: [],
    originalUpNext: [],
    shuffle: false,
    repeat: 'off',
    autoplay: legacyAutoplay,
    skippedSignals: [],
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<QueueState>
    const current = isPersistable(parsed.current) ? parsed.current : null
    const priorityQueue = Array.isArray(parsed.priorityQueue) ? parsed.priorityQueue.filter(isPersistable) : []
    const upNextQueue = Array.isArray(parsed.upNextQueue) ? parsed.upNextQueue.filter(isPersistable) : []
    const originalUpNext = Array.isArray(parsed.originalUpNext)
      ? parsed.originalUpNext.filter(isPersistable)
      : upNextQueue
    const history = Array.isArray(parsed.history) ? parsed.history.filter(isPersistable).slice(-MAX_HISTORY) : []
    const listenedHistory = Array.isArray(parsed.listenedHistory)
      ? parsed.listenedHistory.filter(isPersistable).slice(-10)
      : []
    const repeat: Repeat = parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'off'
    return {
      current,
      history,
      listenedHistory,
      priorityQueue,
      upNextQueue,
      originalUpNext,
      shuffle: Boolean(parsed.shuffle),
      repeat,
      autoplay: typeof parsed.autoplay === 'boolean' ? parsed.autoplay : legacyAutoplay,
      skippedSignals: [],
    }
  } catch {
    return fallback
  }
}

export function savePersistedQueue(state: QueueState): void {
  try {
    const payload = {
      current: isPersistable(state.current) ? state.current : null,
      history: state.history.filter(isPersistable).slice(-20),
      listenedHistory: state.listenedHistory.filter(isPersistable).slice(-10),
      priorityQueue: state.priorityQueue.filter(isPersistable).slice(0, 50),
      upNextQueue: state.upNextQueue.filter(isPersistable).slice(0, 80),
      originalUpNext: state.originalUpNext.filter(isPersistable).slice(0, 80),
      shuffle: state.shuffle,
      repeat: state.repeat,
      autoplay: state.autoplay,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    localStorage.setItem(LEGACY_AUTOPLAY_KEY, state.autoplay ? 'on' : 'off')
  } catch {
    /* ignore quota errors */
  }
}

/** Play a track from a list/context, or jump directly to a track already in the queue. */
export function playTrackInQueue(state: QueueState, track: Track, contextList?: Track[]): QueueState {
  const history =
    state.current && state.current.id !== track.id
      ? [...state.history.filter(h => h.id !== state.current!.id), state.current].slice(-MAX_HISTORY)
      : state.history

  // If this track was in priorityQueue, consume it from priorityQueue
  const priorityQueue = state.priorityQueue.filter(t => t.id !== track.id)

  if (contextList && contextList.length > 0) {
    const idx = contextList.findIndex(t => t.id === track.id)
    const after = idx >= 0 ? contextList.slice(idx + 1) : contextList.filter(t => t.id !== track.id)
    const exclude = new Set([track.id, ...priorityQueue.map(t => t.id)])
    const cleanAfter = dedupeById(after, exclude)
    return {
      ...state,
      current: track,
      history,
      priorityQueue,
      originalUpNext: cleanAfter,
      upNextQueue: state.shuffle ? fisherYates(cleanAfter) : cleanAfter,
    }
  }

  // Jumping to an item already in upNextQueue: remove it (and keep remaining order intact)
  const inUpNext = state.upNextQueue.some(t => t.id === track.id)
  if (inUpNext) {
    const upNextQueue = state.upNextQueue.filter(t => t.id !== track.id)
    const originalUpNext = state.originalUpNext.filter(t => t.id !== track.id)
    return { ...state, current: track, history, priorityQueue, upNextQueue, originalUpNext }
  }

  return {
    ...state,
    current: track,
    history,
    priorityQueue,
  }
}

/** Play Next: inserts at index 0 of priorityQueue (plays right after current track). */
export function enqueuePlayNext(state: QueueState, track: Track): QueueState {
  if (!state.current) {
    return { ...state, current: track }
  }
  if (state.current.id === track.id) return state
  const cleaned = state.priorityQueue.filter(t => t.id !== track.id)
  const upNextQueue = state.upNextQueue.filter(t => t.id !== track.id)
  const originalUpNext = state.originalUpNext.filter(t => t.id !== track.id)
  return {
    ...state,
    priorityQueue: [track, ...cleaned],
    upNextQueue,
    originalUpNext,
  }
}

/** Add to Queue: appends to the end of priorityQueue (plays after other manual items, before Up Next). */
export function enqueueAddToQueue(state: QueueState, track: Track): QueueState {
  if (!state.current) {
    return { ...state, current: track }
  }
  if (state.current.id === track.id) return state
  const cleaned = state.priorityQueue.filter(t => t.id !== track.id)
  const upNextQueue = state.upNextQueue.filter(t => t.id !== track.id)
  const originalUpNext = state.originalUpNext.filter(t => t.id !== track.id)
  return {
    ...state,
    priorityQueue: [...cleaned, track],
    upNextQueue,
    originalUpNext,
  }
}

export function stepNextTrack(
  state: QueueState,
  auto: boolean,
): { state: QueueState; next: Track | null; needsRefill: boolean } {
  if (!state.current) return { state, next: null, needsRefill: false }

  if (auto && state.repeat === 'one') {
    return { state, next: state.current, needsRefill: false }
  }

  const nextHistory = [...state.history.filter(h => h.id !== state.current!.id), state.current].slice(-MAX_HISTORY)

  // 1. Drain manual priorityQueue first
  if (state.priorityQueue.length > 0) {
    const [head, ...restPriority] = state.priorityQueue
    return {
      state: { ...state, current: head, history: nextHistory, priorityQueue: restPriority },
      next: head,
      needsRefill: false,
    }
  }

  // 2. Drain upNextQueue
  if (state.upNextQueue.length > 0) {
    const [head, ...restUpNext] = state.upNextQueue
    const restOriginal = state.originalUpNext.filter(t => t.id !== head.id)
    return {
      state: {
        ...state,
        current: head,
        history: nextHistory,
        upNextQueue: restUpNext,
        originalUpNext: restOriginal,
      },
      next: head,
      needsRefill: false,
    }
  }

  // 3. Repeat All wraps around history
  if (state.repeat === 'all' && nextHistory.length > 0) {
    const [first, ...rest] = nextHistory
    return {
      state: {
        ...state,
        current: first,
        history: [],
        upNextQueue: state.shuffle ? fisherYates(rest) : rest,
        originalUpNext: rest,
      },
      next: first,
      needsRefill: false,
    }
  }

  return { state, next: null, needsRefill: state.autoplay }
}

export function stepPrevTrack(state: QueueState): { state: QueueState; prev: Track | null } {
  if (state.history.length === 0) {
    return { state, prev: state.current }
  }
  const prev = state.history[state.history.length - 1]
  const nextHistory = state.history.slice(0, -1)
  const nextUp = state.current
    ? [state.current, ...state.upNextQueue.filter(t => t.id !== state.current!.id)]
    : state.upNextQueue
  const nextOriginal = state.current
    ? [state.current, ...state.originalUpNext.filter(t => t.id !== state.current!.id)]
    : state.originalUpNext

  return {
    state: {
      ...state,
      current: prev,
      history: nextHistory,
      upNextQueue: nextUp,
      originalUpNext: nextOriginal,
    },
    prev,
  }
}

/** Non-destructive shuffle toggle: preserves originalUpNext so turning shuffle OFF restores order cleanly. */
export function toggleShuffleState(state: QueueState): QueueState {
  const nextShuffle = !state.shuffle
  if (nextShuffle) {
    const base = state.originalUpNext.length > 0 ? state.originalUpNext : state.upNextQueue
    return {
      ...state,
      shuffle: true,
      originalUpNext: base,
      upNextQueue: fisherYates(state.upNextQueue),
    }
  }
  const exclude = new Set([
    ...(state.current ? [state.current.id] : []),
    ...state.priorityQueue.map(t => t.id),
  ])
  const restored = state.originalUpNext.filter(t => !exclude.has(t.id))
  return {
    ...state,
    shuffle: false,
    upNextQueue: restored.length > 0 ? restored : state.upNextQueue,
  }
}

export function reshuffleUpNextState(state: QueueState): QueueState {
  if (state.upNextQueue.length < 2) return { ...state, shuffle: true }
  return {
    ...state,
    shuffle: true,
    upNextQueue: fisherYates(state.upNextQueue),
  }
}

function swapIndex<T>(arr: T[], index: number, dir: -1 | 1): T[] {
  const target = index + dir
  if (index < 0 || index >= arr.length || target < 0 || target >= arr.length) return arr
  const copy = [...arr]
  ;[copy[index], copy[target]] = [copy[target], copy[index]]
  return copy
}

export function movePriorityItem(state: QueueState, index: number, dir: -1 | 1): QueueState {
  return { ...state, priorityQueue: swapIndex(state.priorityQueue, index, dir) }
}

export function moveUpNextItem(state: QueueState, index: number, dir: -1 | 1): QueueState {
  const nextUp = swapIndex(state.upNextQueue, index, dir)
  return {
    ...state,
    upNextQueue: nextUp,
    originalUpNext: state.shuffle ? state.originalUpNext : nextUp,
  }
}

export function removeFromPriority(state: QueueState, trackId: string): QueueState {
  return { ...state, priorityQueue: state.priorityQueue.filter(t => t.id !== trackId) }
}

export function removeFromUpNext(state: QueueState, trackId: string): QueueState {
  return {
    ...state,
    upNextQueue: state.upNextQueue.filter(t => t.id !== trackId),
    originalUpNext: state.originalUpNext.filter(t => t.id !== trackId),
  }
}

export function removeFromAnyQueue(state: QueueState, trackId: string): QueueState {
  return {
    ...state,
    priorityQueue: state.priorityQueue.filter(t => t.id !== trackId),
    upNextQueue: state.upNextQueue.filter(t => t.id !== trackId),
    originalUpNext: state.originalUpNext.filter(t => t.id !== trackId),
  }
}

export function clearPriorityQueue(state: QueueState): QueueState {
  return { ...state, priorityQueue: [] }
}

export function appendUpNextTracks(state: QueueState, fresh: Track[]): QueueState {
  const exclude = new Set([
    ...(state.current ? [state.current.id] : []),
    ...state.priorityQueue.map(t => t.id),
    ...state.upNextQueue.map(t => t.id),
  ])
  const deduped = dedupeById(fresh, exclude)
  if (deduped.length === 0) return state
  return {
    ...state,
    upNextQueue: [...state.upNextQueue, ...deduped],
    originalUpNext: [...state.originalUpNext, ...deduped],
  }
}

export function replaceUpNextTracks(state: QueueState, fresh: Track[]): QueueState {
  const exclude = new Set([
    ...(state.current ? [state.current.id] : []),
    ...state.priorityQueue.map(t => t.id),
  ])
  const deduped = dedupeById(fresh, exclude)
  return {
    ...state,
    upNextQueue: state.shuffle ? fisherYates(deduped) : deduped,
    originalUpNext: deduped,
  }
}

export function recordSkipSignal(state: QueueState, track: Track): QueueState {
  const exists = state.skippedSignals.some(
    s => s.artist.toLowerCase() === track.artist.toLowerCase() && s.title.toLowerCase() === track.title.toLowerCase(),
  )
  const cleanedListened = state.listenedHistory.filter(t => t.id !== track.id)
  if (exists) return { ...state, listenedHistory: cleanedListened }
  return {
    ...state,
    listenedHistory: cleanedListened,
    skippedSignals: [...state.skippedSignals, { artist: track.artist, title: track.title, ts: Date.now() }].slice(
      -MAX_SKIPPED,
    ),
  }
}

/** Records a track that was genuinely listened to (>= 15s or completed) for session vibe context. */
export function recordListenedTrack(state: QueueState, track: Track): QueueState {
  if (!track.id || !track.title) return state
  const isSkipped = state.skippedSignals.some(
    s => s.artist.toLowerCase() === track.artist.toLowerCase() && s.title.toLowerCase() === track.title.toLowerCase(),
  )
  if (isSkipped) return state
  const filtered = state.listenedHistory.filter(t => t.id !== track.id)
  return {
    ...state,
    listenedHistory: [...filtered, track].slice(-10),
  }
}

/** Patch a track's resolved youtubeId in-place across current / priorityQueue / upNextQueue. */
export function patchTrackYouTubeId(state: QueueState, trackId: string, youtubeId: string): QueueState {
  const patch = (t: Track) => (t.id === trackId && !t.youtubeId ? { ...t, youtubeId } : t)
  return {
    ...state,
    current: state.current ? patch(state.current) : null,
    priorityQueue: state.priorityQueue.map(patch),
    upNextQueue: state.upNextQueue.map(patch),
    originalUpNext: state.originalUpNext.map(patch),
  }
}

export const getImmediateNextTrack = (state: QueueState): Track | null =>
  state.priorityQueue[0] ?? state.upNextQueue[0] ?? null

export const getRemainingCount = (state: QueueState): number =>
  state.priorityQueue.length + state.upNextQueue.length

export const getFlatQueue = (state: QueueState): Track[] => [
  ...(state.current ? [state.current] : []),
  ...state.priorityQueue,
  ...state.upNextQueue,
]
