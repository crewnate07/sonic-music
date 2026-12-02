import type { Track } from '../types'
import type { QueueState, Repeat } from '../audio/queueEngine'
import type { TasteMemorySnapshot } from './tasteMemory'

export interface CloudQueueSnapshot {
  current: Track | null
  priorityQueue: Track[]
  upNextQueue: Track[]
  originalUpNext: Track[]
  shuffle: boolean
  repeat: Repeat
  autoplay: boolean
}

export interface CloudSyncPayload {
  deviceId: string
  updatedAt: number
  queue: CloudQueueSnapshot
  tasteMemory?: TasteMemorySnapshot
}

const DEVICE_ID_KEY = 'sonic:device-id'

export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY)
    if (!id) {
      id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      localStorage.setItem(DEVICE_ID_KEY, id)
    }
    return id
  } catch {
    return 'dev-ephemeral'
  }
}

const isSyncableTrack = (t: Track | null | undefined): t is Track =>
  Boolean(t && t.id && !t.src.startsWith('blob:'))

/** Keeps cloud payload compact (< 96 KB) and strips ephemeral local blob: tracks. */
export function buildCloudQueueSnapshot(state: QueueState): CloudQueueSnapshot {
  return {
    current: isSyncableTrack(state.current) ? state.current : null,
    priorityQueue: state.priorityQueue.filter(isSyncableTrack).slice(0, 30),
    upNextQueue: state.upNextQueue.filter(isSyncableTrack).slice(0, 40),
    originalUpNext: state.originalUpNext.filter(isSyncableTrack).slice(0, 40),
    shuffle: state.shuffle,
    repeat: state.repeat,
    autoplay: state.autoplay,
  }
}

export async function pullCloudState(): Promise<{ enabled: boolean; state: CloudSyncPayload | null }> {
  try {
    const res = await fetch('/api/yt-sync?kind=cloud-state', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
    if (!res.ok) return { enabled: false, state: null }
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) return { enabled: false, state: null }
    const data = (await res.json()) as { enabled?: boolean; state?: CloudSyncPayload | null }
    return {
      enabled: Boolean(data.enabled),
      state: data.state ?? null,
    }
  } catch {
    return { enabled: false, state: null }
  }
}

export async function pushCloudState(payload: CloudSyncPayload): Promise<{ enabled: boolean; ok: boolean }> {
  try {
    const res = await fetch('/api/yt-sync?kind=cloud-state', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) return { enabled: false, ok: false }
    const data = (await res.json()) as { enabled?: boolean; ok?: boolean }
    return { enabled: Boolean(data.enabled), ok: Boolean(data.ok) }
  } catch {
    return { enabled: false, ok: false }
  }
}
