import { useEffect, useRef, useState } from 'react'
import { Check, ListPlus, Plus, X } from 'lucide-react'
import type { Track } from '../types'
import { useLibrary } from '../state/LibraryContext'
import { artOf } from '../lib'

interface Props {
  track: Track
  onClose: () => void
}

/** Floating Liquid Glass sheet to add/remove a track across local playlists or create one inline. */
export function PlaylistPickerModal({ track, onClose }: Props) {
  const lib = useLibrary()
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    lib.createPlaylist(name, track)
    setName('')
  }

  return (
    <div
      className="scrim fixed inset-0 z-[70] grid place-items-end p-3 sm:place-items-center"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Add ${track.title} to playlist`}
        className="picker lg-sheet lg-live modal-in"
      >
        <div className="picker__head">
          <div className="picker__track">
            <img src={artOf(track)} alt="" />
            <div style={{ minWidth: 0 }}>
              <p className="picker__title">{track.title}</p>
              <p className="picker__artist">{track.artist}</p>
            </div>
          </div>
          <button type="button" className="picker__close" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <form className="picker__new" onSubmit={handleCreate}>
          <input
            ref={inputRef}
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="New playlist name…"
            aria-label="New playlist name"
            maxLength={48}
          />
          <button type="submit" disabled={!name.trim()} className="picker__create">
            <Plus size={15} /> Create
          </button>
        </form>

        <div className="picker__list">
          {lib.playlists.length === 0 ? (
            <div className="picker__empty">
              <ListPlus size={20} aria-hidden="true" />
              <span>No playlists yet. Create your first one above.</span>
            </div>
          ) : (
            lib.playlists.map(pl => {
              const has = pl.tracks.some(t => t.id === track.id)
              return (
                <button
                  key={pl.id}
                  type="button"
                  className="picker__row"
                  data-in={has}
                  onClick={() =>
                    has ? lib.removeTrackFromPlaylist(pl.id, track.id) : lib.addTrackToPlaylist(pl.id, track)
                  }
                >
                  <div style={{ minWidth: 0 }}>
                    <span className="picker__pl-name">{pl.name}</span>
                    <span className="picker__pl-count mono">
                      {String(pl.tracks.length).padStart(2, '0')} tracks
                    </span>
                  </div>
                  <span className="picker__check" aria-hidden="true">
                    {has ? <Check size={14} strokeWidth={2.6} /> : <Plus size={14} />}
                  </span>
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
