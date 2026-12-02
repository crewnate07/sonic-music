import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Track } from '../types'

export interface AuthUser {
  name: string
  email: string
  picture?: string
}

export interface YouTubePlaylistSummary {
  id: string
  name: string
  itemCount: number
  artwork?: string
}

interface SyncedCache {
  likedTracks: Track[]
  playlists: YouTubePlaylistSummary[]
  topArtists: string[]
  syncedAt: number
}

const SYNC_CACHE_KEY = 'sonic:yt-library:v1'
const SYNC_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

function readSyncedCache(): SyncedCache | null {
  try {
    const raw = localStorage.getItem(SYNC_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SyncedCache
    if (!parsed || typeof parsed.syncedAt !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

function writeSyncedCache(data: SyncedCache | null): void {
  try {
    if (!data) localStorage.removeItem(SYNC_CACHE_KEY)
    else localStorage.setItem(SYNC_CACHE_KEY, JSON.stringify(data))
  } catch {
    /* ignore */
  }
}

/** Synchronous readers used by queueBridge.ts to enrich /api/yt-bridge with the signed-in user's YouTube Music taste. */
export function getSyncedYouTubeTasteArtists(): string[] {
  const cached = readSyncedCache()
  if (!cached || Date.now() - cached.syncedAt > SYNC_TTL_MS * 4) return []
  return cached.topArtists.slice(0, 10)
}

export function getSyncedYouTubeTasteTracks(): { title: string; artist: string }[] {
  const cached = readSyncedCache()
  if (!cached || Date.now() - cached.syncedAt > SYNC_TTL_MS * 4) return []
  return cached.likedTracks.slice(0, 8).map(t => ({ title: t.title, artist: t.artist }))
}

interface AuthCtx {
  user: AuthUser | null
  configured: boolean
  loading: boolean
  authNotice: string | null
  ytLiked: Track[]
  ytPlaylists: YouTubePlaylistSummary[]
  ytTopArtists: string[]
  ytSyncing: boolean
  ytSyncedAt: number | null
  login(): void
  logout(): Promise<void>
  syncYouTube(force?: boolean): Promise<void>
  loadYouTubePlaylist(playlistId: string): Promise<Track[]>
  clearAuthNotice(): void
}

const C = createContext<AuthCtx>(null as never)
export const useAuth = () => useContext(C)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [configured, setConfigured] = useState(true)
  const [loading, setLoading] = useState(true)
  const [authNotice, setAuthNotice] = useState<string | null>(null)

  const initialCache = readSyncedCache()
  const [ytLiked, setYtLiked] = useState<Track[]>(() => initialCache?.likedTracks ?? [])
  const [ytPlaylists, setYtPlaylists] = useState<YouTubePlaylistSummary[]>(() => initialCache?.playlists ?? [])
  const [ytTopArtists, setYtTopArtists] = useState<string[]>(() => initialCache?.topArtists ?? [])
  const [ytSyncedAt, setYtSyncedAt] = useState<number | null>(() => initialCache?.syncedAt ?? null)
  const [ytSyncing, setYtSyncing] = useState(false)

  const syncYouTube = useCallback(async (force = false) => {
    const cached = readSyncedCache()
    if (!force && cached && Date.now() - cached.syncedAt < SYNC_TTL_MS && cached.likedTracks.length > 0) {
      return
    }
    setYtSyncing(true)
    try {
      const res = await fetch('/api/yt-sync?kind=library', { credentials: 'same-origin' })
      if (res.status === 401) {
        setUser(null)
        return
      }
      if (!res.ok) return
      const data = (await res.json()) as Partial<SyncedCache>
      const next: SyncedCache = {
        likedTracks: Array.isArray(data.likedTracks) ? data.likedTracks : [],
        playlists: Array.isArray(data.playlists) ? data.playlists : [],
        topArtists: Array.isArray(data.topArtists) ? data.topArtists : [],
        syncedAt: data.syncedAt || Date.now(),
      }
      setYtLiked(next.likedTracks)
      setYtPlaylists(next.playlists)
      setYtTopArtists(next.topArtists)
      setYtSyncedAt(next.syncedAt)
      writeSyncedCache(next)
    } catch {
      /* ignore transient errors */
    } finally {
      setYtSyncing(false)
    }
  }, [])

  // Check HttpOnly session on boot + handle OAuth callback notice cleanly
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const status = params.get('auth')
    if (status) {
      if (status === 'ok') setAuthNotice('Signed in to YouTube Music · Syncing your taste…')
      else if (status === 'unconfigured') setAuthNotice('Google OAuth env vars not set on server yet.')
      else if (status === 'denied') setAuthNotice('Google sign-in was cancelled.')
      else setAuthNotice('Could not complete Google sign-in. Please try again.')
      params.delete('auth')
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`
      window.history.replaceState({}, '', cleanUrl)
    }

    fetch('/api/auth?action=me', { credentials: 'same-origin' })
      .then(async res => {
        if (!res.ok) return null
        const ct = res.headers.get('content-type') || ''
        if (!ct.includes('application/json')) return null
        return (await res.json()) as { authenticated?: boolean; configured?: boolean; user?: AuthUser | null }
      })
      .then(data => {
        if (!data) {
          setConfigured(false)
          return
        }
        setConfigured(Boolean(data.configured))
        if (data.authenticated && data.user) {
          setUser(data.user)
          void syncYouTube(status === 'ok')
        } else {
          setUser(null)
        }
      })
      .catch(() => {
        setConfigured(false)
      })
      .finally(() => setLoading(false))
  }, [syncYouTube])

  const login = useCallback(() => {
    window.location.href = '/api/auth?action=login'
  }, [])

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth?action=logout', {
        method: 'POST',
        credentials: 'same-origin',
      })
    } catch {
      /* ignore */
    }
    setUser(null)
    setYtLiked([])
    setYtPlaylists([])
    setYtTopArtists([])
    setYtSyncedAt(null)
    writeSyncedCache(null)
  }, [])

  const loadYouTubePlaylist = useCallback(async (playlistId: string): Promise<Track[]> => {
    try {
      const res = await fetch(`/api/yt-sync?kind=playlist&playlistId=${encodeURIComponent(playlistId)}`, {
        credentials: 'same-origin',
      })
      if (!res.ok) return []
      const data = (await res.json()) as { tracks?: Track[] }
      return Array.isArray(data.tracks) ? data.tracks : []
    } catch {
      return []
    }
  }, [])

  const clearAuthNotice = useCallback(() => setAuthNotice(null), [])

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      configured,
      loading,
      authNotice,
      ytLiked,
      ytPlaylists,
      ytTopArtists,
      ytSyncing,
      ytSyncedAt,
      login,
      logout,
      syncYouTube,
      loadYouTubePlaylist,
      clearAuthNotice,
    }),
    [
      user,
      configured,
      loading,
      authNotice,
      ytLiked,
      ytPlaylists,
      ytTopArtists,
      ytSyncing,
      ytSyncedAt,
      login,
      logout,
      syncYouTube,
      loadYouTubePlaylist,
      clearAuthNotice,
    ],
  )

  return <C.Provider value={value}>{children}</C.Provider>
}
