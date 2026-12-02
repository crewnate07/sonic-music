import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Track } from '../types'
import { recordTrackLikeSignal } from '../services/tasteMemory'

export interface Playlist {
  id: string
  name: string
  createdAt: number
  tracks: Track[]
}

const LIKED_KEY = 'sonic:liked:v1'
const RECENT_KEY = 'sonic:recent:v1'
const PLAYLISTS_KEY = 'sonic:playlists:v1'
const MAX_RECENT = 30

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore storage quota / private mode errors */
  }
}

interface LibraryCtx {
  liked: Track[]
  recent: Track[]
  playlists: Playlist[]
  isLiked(trackId: string): boolean
  toggleLike(track: Track): void
  recordPlay(track: Track): void
  clearRecent(): void
  createPlaylist(name: string, initialTrack?: Track): Playlist
  renamePlaylist(id: string, name: string): void
  deletePlaylist(id: string): void
  addTrackToPlaylist(playlistId: string, track: Track): void
  removeTrackFromPlaylist(playlistId: string, trackId: string): void
}

const Ctx = createContext<LibraryCtx>(null as never)
export const useLibrary = () => useContext(Ctx)

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [liked, setLiked] = useState<Track[]>(() => readJSON<Track[]>(LIKED_KEY, []))
  const [recent, setRecent] = useState<Track[]>(() => readJSON<Track[]>(RECENT_KEY, []))
  const [playlists, setPlaylists] = useState<Playlist[]>(() => readJSON<Playlist[]>(PLAYLISTS_KEY, []))

  useEffect(() => { writeJSON(LIKED_KEY, liked) }, [liked])
  useEffect(() => { writeJSON(RECENT_KEY, recent) }, [recent])
  useEffect(() => { writeJSON(PLAYLISTS_KEY, playlists) }, [playlists])

  const likedIds = useMemo(() => new Set(liked.map(t => t.id)), [liked])
  const isLiked = useCallback((id: string) => likedIds.has(id), [likedIds])

  const toggleLike = useCallback((track: Track) => {
    setLiked(prev => {
      const exists = prev.some(t => t.id === track.id)
      recordTrackLikeSignal(track, !exists)
      return exists ? prev.filter(t => t.id !== track.id) : [track, ...prev]
    })
  }, [])

  const recordPlay = useCallback((track: Track) => {
    setRecent(prev => [track, ...prev.filter(t => t.id !== track.id)].slice(0, MAX_RECENT))
  }, [])

  const clearRecent = useCallback(() => setRecent([]), [])

  const createPlaylist = useCallback((name: string, initialTrack?: Track): Playlist => {
    const clean = name.trim() || 'Untitled Playlist'
    const pl: Playlist = {
      id: `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      createdAt: Date.now(),
      tracks: initialTrack ? [initialTrack] : [],
    }
    setPlaylists(prev => [pl, ...prev])
    return pl
  }, [])

  const renamePlaylist = useCallback((id: string, name: string) => {
    const clean = name.trim()
    if (!clean) return
    setPlaylists(prev => prev.map(p => (p.id === id ? { ...p, name: clean } : p)))
  }, [])

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists(prev => prev.filter(p => p.id !== id))
  }, [])

  const addTrackToPlaylist = useCallback((playlistId: string, track: Track) => {
    setPlaylists(prev =>
      prev.map(p => {
        if (p.id !== playlistId) return p
        if (p.tracks.some(t => t.id === track.id)) return p
        return { ...p, tracks: [...p.tracks, track] }
      }),
    )
  }, [])

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists(prev =>
      prev.map(p => (p.id === playlistId ? { ...p, tracks: p.tracks.filter(t => t.id !== trackId) } : p)),
    )
  }, [])

  const value = useMemo<LibraryCtx>(
    () => ({
      liked,
      recent,
      playlists,
      isLiked,
      toggleLike,
      recordPlay,
      clearRecent,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
    }),
    [
      liked,
      recent,
      playlists,
      isLiked,
      toggleLike,
      recordPlay,
      clearRecent,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
