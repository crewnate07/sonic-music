import { useState } from 'react'
import { ArrowLeft, Check, ListMusic, Pencil, Play, Plus, Shuffle, Trash2 } from 'lucide-react'
import { useLibrary, type Playlist } from '../state/LibraryContext'
import { usePlayer } from '../audio/PlayerContext'
import { artOf, fmt } from '../lib'
import TrackRow from '../components/TrackRow'

function PlaylistCollage({ pl }: { pl: Playlist }) {
  const covers = pl.tracks.slice(0, 4)
  if (covers.length === 0) {
    return (
      <div className="pl-collage pl-collage--single">
        <div className="pl-collage__empty mono">{pl.name.slice(0, 2).toUpperCase()}</div>
      </div>
    )
  }
  if (covers.length < 4) {
    return (
      <div className="pl-collage pl-collage--single">
        <img src={artOf(covers[0])} alt="" draggable={false} />
      </div>
    )
  }
  return (
    <div className="pl-collage">
      {covers.map(t => (
        <img key={t.id} src={artOf(t)} alt="" draggable={false} />
      ))}
    </div>
  )
}

interface Props {
  selectedId: string | null
  onSelect: (id: string | null) => void
  onBrowse: () => void
}

export default function Playlists({ selectedId, onSelect, onBrowse }: Props) {
  const lib = useLibrary()
  const p = usePlayer()
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [draftName, setDraftName] = useState('')

  const active = selectedId ? lib.playlists.find(pl => pl.id === selectedId) ?? null : null

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    const created = lib.createPlaylist(newName)
    setNewName('')
    onSelect(created.id)
  }

  if (active) {
    const totalSec = active.tracks.reduce((acc, t) => acc + (t.duration || 0), 0)

    const startRename = () => {
      setDraftName(active.name)
      setRenaming(true)
    }

    const saveRename = (e: React.FormEvent) => {
      e.preventDefault()
      if (draftName.trim()) lib.renamePlaylist(active.id, draftName)
      setRenaming(false)
    }

    const playList = (shuffled = false) => {
      if (!active.tracks.length) return
      const list = shuffled ? [...active.tracks].sort(() => Math.random() - 0.5) : active.tracks
      p.play(list[0], list)
    }

    return (
      <div className="home-head">
        <button
          type="button"
          className="btn-glass lg-pill lg-live"
          style={{ height: 38, padding: '0 15px', fontSize: '0.82rem' }}
          onClick={() => {
            setRenaming(false)
            onSelect(null)
          }}
        >
          <ArrowLeft size={15} /> All Playlists
        </button>

        <section className="pl-hero">
          <PlaylistCollage pl={active} />
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="feature__kicker mono">
              Playlist · {String(active.tracks.length).padStart(2, '0')} tracks · {fmt(totalSec)}
            </span>

            {renaming ? (
              <form onSubmit={saveRename} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  value={draftName}
                  onChange={e => setDraftName(e.target.value)}
                  className="pl-rename-input"
                  autoFocus
                  maxLength={48}
                  aria-label="Rename playlist"
                />
                <button type="submit" className="btn-solid" style={{ height: 38, padding: '0 14px' }}>
                  <Check size={15} /> Save
                </button>
              </form>
            ) : (
              <h1 className="feature__title">{active.name}</h1>
            )}

            <div className="btn-row">
              {active.tracks.length > 0 && (
                <>
                  <button type="button" className="btn-solid" onClick={() => playList(false)}>
                    <Play size={15} fill="currentColor" /> Play all
                  </button>
                  <button type="button" className="btn-glass lg-pill lg-live" onClick={() => playList(true)}>
                    <Shuffle size={14} /> Shuffle
                  </button>
                </>
              )}
              {!renaming && (
                <button type="button" className="btn-glass lg-pill lg-live" onClick={startRename}>
                  <Pencil size={14} /> Rename
                </button>
              )}
              <button
                type="button"
                className="btn-glass lg-pill lg-live"
                style={{ color: 'var(--accent)' }}
                onClick={() => {
                  lib.deletePlaylist(active.id)
                  onSelect(null)
                }}
              >
                <Trash2 size={14} /> Delete
              </button>
            </div>
          </div>
        </section>

        <section className="sec">
          {active.tracks.length === 0 ? (
            <div className="empty-block">
              <ListMusic size={26} style={{ color: 'var(--ink-3)' }} />
              <h3>This playlist is empty</h3>
              <p>Click the + icon on any track in Home, Search, or Library to add songs to “{active.name}”.</p>
              <button type="button" className="btn-solid" style={{ marginTop: 10 }} onClick={onBrowse}>
                Find tracks
              </button>
            </div>
          ) : (
            <div className="index">
              {active.tracks.map((t, i) => (
                <TrackRow
                  key={t.id}
                  t={t}
                  list={active.tracks}
                  n={i + 1}
                  onRemove={() => lib.removeTrackFromPlaylist(active.id, t.id)}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    )
  }

  return (
    <div className="home-head">
      <div className="page-kicker mono">Collections · {String(lib.playlists.length).padStart(2, '0')} Saved</div>
      <h1 className="page-title">
        Your <span className="serif">playlists.</span>
      </h1>

      <form className="pl-create-bar" onSubmit={handleCreate}>
        <input
          type="text"
          value={newName}
          onChange={e => setNewName(e.target.value)}
          placeholder="Name a new playlist…"
          aria-label="New playlist name"
          maxLength={48}
          className="pl-create-input lg-pill lg-live"
        />
        <button type="submit" disabled={!newName.trim()} className="btn-solid" style={{ opacity: newName.trim() ? 1 : 0.45 }}>
          <Plus size={16} /> Create playlist
        </button>
      </form>

      {lib.playlists.length === 0 ? (
        <div className="empty-block">
          <ListMusic size={26} style={{ color: 'var(--ink-3)' }} />
          <h3>No playlists yet</h3>
          <p>Create a collection above, or tap the playlist icon on any track to organize your favorite music locally.</p>
        </div>
      ) : (
        <div className="pl-grid">
          {lib.playlists.map(pl => (
            <button key={pl.id} type="button" className="pl-card" onClick={() => onSelect(pl.id)}>
              <PlaylistCollage pl={pl} />
              <p className="pl-card__name">{pl.name}</p>
              <p className="pl-card__meta mono">{String(pl.tracks.length).padStart(2, '0')} tracks</p>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
