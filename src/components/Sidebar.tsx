import { FolderOpen, Home, Library, ListMusic, Moon, Plus, Search, Settings, Sun, type LucideIcon } from 'lucide-react'
import { useTheme } from '../theme/ThemeContext'
import { usePlayer } from '../audio/PlayerContext'
import { useLibrary } from '../state/LibraryContext'
import { useLens } from '../hooks/useLens'
import { SonicLogo } from './SonicLogo'

export type View = 'home' | 'search' | 'library' | 'playlists' | 'downloads' | 'now'

type Item = [View, string, LucideIcon]
const browse: Item[] = [['home', 'Home', Home], ['search', 'Search', Search]]
const yours: Item[] = [['library', 'Library', Library], ['playlists', 'Playlists', ListMusic], ['downloads', 'Local & Link', FolderOpen]]
const tabs: Item[] = [['home', 'Home', Home], ['library', 'Library', Library], ['playlists', 'Playlists', ListMusic], ['downloads', 'Local', FolderOpen]]

interface Props {
  view: View
  go: (v: View) => void
  onSearch: () => void
  onSettings: () => void
  selectedPlaylistId: string | null
  onOpenPlaylist: (id: string | null) => void
  compact: boolean
}

/**
 * Desktop: floating living Liquid Glass sidebar with elastic lens + live playlist links.
 * Mobile: iOS 26 style tab pill + detached circular search button.
 */
export default function Sidebar({ view, go, onSearch, onSettings, selectedPlaylistId, onOpenPlaylist, compact }: Props) {
  const { surface, toggleSurface } = useTheme()
  const player = usePlayer()
  const lib = useLibrary()
  const desk = useLens(view)
  const mob = useLens(view)

  const open = (v: View) => {
    if (v === 'search') {
      onSearch()
      return
    }
    if (v === 'playlists') onOpenPlaylist(null)
    go(v)
  }

  const item = ([v, label, I]: Item) => (
    <button
      key={v}
      type="button"
      className="sb__item"
      data-current={view === v}
      aria-current={view === v ? 'page' : undefined}
      onClick={() => open(v)}
    >
      <I size={19} strokeWidth={2} aria-hidden="true" />
      {label}
    </button>
  )

  return (
    <>
      <aside className="sb lg-sheet lg-live" aria-label="Main navigation">
        <div className="sb__brand">
          <SonicLogo size={28} playing={player.playing} />
          <span>Sonic</span>
        </div>

        <div ref={desk.ref} className="sb__nav">
          {desk.style && (
            <span
              className="nav-lens"
              data-moving={desk.moving || undefined}
              style={desk.style}
              aria-hidden="true"
            />
          )}
          <p className="sb__label mono">Browse</p>
          {browse.map(item)}
          <p className="sb__label mono">Your Music</p>
          {yours.map(item)}
        </div>

        {/* User Playlists quick list */}
        <div className="sb__playlists">
          <div className="sb__pl-head">
            <span className="mono">Playlists</span>
            <button
              type="button"
              className="sb__pl-add"
              aria-label="Create playlist"
              title="Open Playlists"
              onClick={() => {
                onOpenPlaylist(null)
                go('playlists')
              }}
            >
              <Plus size={14} />
            </button>
          </div>
          {lib.playlists.length === 0 ? (
            <button
              type="button"
              className="sb__pl-item"
              onClick={() => {
                onOpenPlaylist(null)
                go('playlists')
              }}
            >
              <span>Create your first…</span>
              <span className="mono">+</span>
            </button>
          ) : (
            lib.playlists.map(pl => (
              <button
                key={pl.id}
                type="button"
                className="sb__pl-item"
                data-active={view === 'playlists' && selectedPlaylistId === pl.id}
                onClick={() => {
                  onOpenPlaylist(pl.id)
                  go('playlists')
                }}
              >
                <span>{pl.name}</span>
                <span className="mono">{String(pl.tracks.length).padStart(2, '0')}</span>
              </button>
            ))
          )}
        </div>

        <div className="sb__foot">
          <button type="button" className="sb__item" onClick={onSettings} aria-haspopup="dialog">
            <Settings size={19} aria-hidden="true" />
            Settings
          </button>
          <button
            type="button"
            className="sb__icon"
            onClick={toggleSurface}
            aria-label={surface === 'light' ? 'Switch to Dark OLED' : 'Switch to Daylight'}
            title={surface === 'light' ? 'Dark OLED' : 'Daylight'}
          >
            {surface === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </aside>

      <nav className="tabbar-wrap" data-compact={compact} aria-label="Main navigation">
        <div ref={mob.ref} className="tabbar lg-pill lg-live">
          {mob.style && (
            <span
              className="nav-lens"
              data-moving={mob.moving || undefined}
              style={mob.style}
              aria-hidden="true"
            />
          )}
          {tabs.map(([v, label, I]) => (
            <button
              key={v}
              type="button"
              className="tabbar__item"
              data-current={view === v}
              aria-current={view === v ? 'page' : undefined}
              aria-label={label}
              onClick={() => open(v)}
            >
              <I size={21} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="tabbar__search lg-circle lg-live"
          data-current={view === 'search'}
          aria-label="Search"
          onClick={onSearch}
        >
          <Search size={22} aria-hidden="true" />
        </button>
      </nav>
    </>
  )
}
