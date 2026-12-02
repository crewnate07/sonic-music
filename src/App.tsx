import { useCallback, useEffect, useRef, useState } from 'react'
import { Search as SearchIcon, Settings } from 'lucide-react'
import { PlayerProvider, usePlayer } from './audio/PlayerContext'
import { timeStore } from './audio/TimeContext'
import { LibraryProvider, useLibrary } from './state/LibraryContext'
import { AuthProvider, useAuth } from './state/AuthContext'
import { provider } from './services/mockProvider'
import Sidebar, { type View } from './components/Sidebar'
import PlayerBar from './components/PlayerBar'
import QueueDrawer from './components/QueueDrawer'
import SettingsModal from './components/SettingsModal'
import { PasswordGate } from './components/PasswordGate'
import Welcome from './welcome/Welcome'
import { markWelcomeSeen, shouldShowWelcome } from './welcome/welcomeState'
import Home from './pages/Home'
import Search from './pages/Search'
import Library from './pages/Library'
import Playlists from './pages/Playlists'
import Download from './pages/Download'
import NowPlaying from './pages/NowPlaying'
import PageTransition from './components/PageTransition'
import { LiquidGlassDefs } from './components/LiquidGlassDefs'
import { useGlassPhysics } from './hooks/useGlassPhysics'

/** The playing track's hue tints ambient glass caustics, and each play is recorded in Recent history. */
function PlaybackObserver() {
  const track = usePlayer().track
  const { recordPlay } = useLibrary()
  const hue = track?.hue

  useEffect(() => {
    const r = document.documentElement.style
    if (hue === undefined) r.removeProperty('--hue')
    else r.setProperty('--hue', String(hue))
    return () => { r.removeProperty('--hue') }
  }, [hue])

  useEffect(() => {
    if (track) recordPlay(track)
  }, [track, recordPlay])

  return null
}

function AuthToast() {
  const { authNotice, clearAuthNotice } = useAuth()
  useEffect(() => {
    if (!authNotice) return
    const id = window.setTimeout(clearAuthNotice, 3800)
    return () => window.clearTimeout(id)
  }, [authNotice, clearAuthNotice])
  if (!authNotice) return null
  return (
    <div className="toast lg-pill" role="status" aria-live="polite">
      {authNotice}
    </div>
  )
}

/** Global keyboard shortcuts: Space play/pause, ←/→ seek 5s, / focus search, L like, Q queue, Shift+N Now Playing. */
function Shortcuts({
  enabled,
  onSearch,
  onOpenNow,
  onToggleQueue,
}: {
  enabled: boolean
  onSearch: () => void
  onOpenNow: () => void
  onToggleQueue: () => void
}) {
  const p = usePlayer()
  const lib = useLibrary()
  const pRef = useRef(p); pRef.current = p
  const lRef = useRef(lib); lRef.current = lib

  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const el = e.target as HTMLElement
      if (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return
      const pl = pRef.current
      if (e.key === ' ' && el.tagName !== 'BUTTON' && el.tagName !== 'A') { e.preventDefault(); pl.toggle() }
      else if (e.key === 'ArrowRight' && pl.track) { e.preventDefault(); pl.seek(Math.min(timeStore.getDuration() || 0, timeStore.getTime() + 5)) }
      else if (e.key === 'ArrowLeft' && pl.track) { e.preventDefault(); pl.seek(Math.max(0, timeStore.getTime() - 5)) }
      else if (e.key === '/') { e.preventDefault(); onSearch() }
      else if ((e.key === 'l' || e.key === 'L') && pl.track) { e.preventDefault(); lRef.current.toggleLike(pl.track) }
      else if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); onToggleQueue() }
      else if (e.key === 'N' && e.shiftKey && pl.track) { onOpenNow() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled, onSearch, onOpenNow, onToggleQueue])
  return null
}

/** True while the user scrolls down past the fold; false again as soon as they scroll up. */
function useScrollCompact() {
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const y = window.scrollY
        if (Math.abs(y - last) < 6) return
        setCompact(y > 120 && y > last)
        last = y
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf) }
  }, [])
  return compact
}

export default function App() {
  const [view, setView] = useState<View>('home')
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null)
  const [nowOpen, setNowOpen] = useState(false)
  const [queueOpen, setQueueOpen] = useState(false)
  const [input, setInput] = useState('')
  const [q, setQ] = useState('')
  const [sug, setSug] = useState<string[]>([])
  const [welcome, setWelcome] = useState(shouldShowWelcome)
  const [settings, setSettings] = useState(false)
  const compact = useScrollCompact()

  const shell = useRef<HTMLDivElement>(null)
  const main = useRef<HTMLElement>(null)
  const wasWelcome = useRef(welcome)
  const searchRef = useRef<HTMLInputElement>(null)

  // Activate pointer-reactive Fresnel rim highlights & specular light across in-app Liquid Glass chrome
  useGlassPhysics(!welcome)

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(input)
      if (input.trim()) setView('search')
    }, 1300)
    return () => clearTimeout(t)
  }, [input])

  const submitSearchNow = useCallback((val: string) => {
    setQ(val)
    if (val.trim()) setView('search')
  }, [])

  useEffect(() => {
    provider.suggest(input).then(setSug).catch(() => setSug([]))
  }, [input])

  useEffect(() => {
    if (shell.current) shell.current.inert = welcome
    document.documentElement.style.overflow = welcome ? 'hidden' : ''
    if (wasWelcome.current && !welcome) main.current?.focus({ preventScroll: true })
    wasWelcome.current = welcome
    return () => { document.documentElement.style.overflow = '' }
  }, [welcome])

  const go = useCallback((v: View) => {
    setView(v)
    window.scrollTo({ top: 0 })
  }, [])

  const focusSearch = useCallback(() => {
    setView('search')
    requestAnimationFrame(() => searchRef.current?.focus())
  }, [])

  const openNow = useCallback(() => setNowOpen(true), [])
  const closeNow = useCallback(() => setNowOpen(false), [])
  const openQueue = useCallback(() => setQueueOpen(true), [])
  const closeQueue = useCallback(() => setQueueOpen(false), [])
  const toggleQueue = useCallback(() => setQueueOpen(v => !v), [])
  const welcomeDone = useCallback(() => setWelcome(false), [])
  const closeSettings = useCallback(() => setSettings(false), [])

  return (
    <>
      <LiquidGlassDefs />
      <PasswordGate>
        <AuthProvider>
          <LibraryProvider>
            <PlayerProvider>
              <PlaybackObserver />
              <AuthToast />
            <Shortcuts enabled={!welcome && !settings} onSearch={focusSearch} onOpenNow={openNow} onToggleQueue={toggleQueue} />

            {/* Subtle studio ambient caustic layer behind floating glass chrome */}
            <div className="app-ambient" aria-hidden="true">
              <span className="app-ambient__orb app-ambient__orb--a" />
              <span className="app-ambient__orb app-ambient__orb--b" />
            </div>

            <div ref={shell} className="app" aria-hidden={welcome || undefined}>
              <Sidebar
                view={view}
                go={go}
                onSearch={focusSearch}
                onSettings={() => setSettings(true)}
                selectedPlaylistId={selectedPlaylistId}
                onOpenPlaylist={setSelectedPlaylistId}
                compact={compact}
              />

              <div className="app-main">
                <div className="topbar" data-view={view}>
                  <label className="search-pill lg-pill lg-live">
                    <SearchIcon size={17} aria-hidden="true" />
                    <input
                      ref={searchRef}
                      list="sug"
                      value={input}
                      onChange={e => setInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          submitSearchNow(input)
                        }
                      }}
                      onFocus={() => setView('search')}
                      placeholder="Search YouTube Music"
                      aria-label="Search YouTube Music"
                    />
                    <datalist id="sug">{sug.map(s => <option key={s} value={s} />)}</datalist>
                    <kbd className="mono" aria-hidden="true">/</kbd>
                  </label>
                  <button
                    type="button"
                    aria-label="Settings"
                    aria-haspopup="dialog"
                    onClick={() => setSettings(true)}
                    className="topbar__settings lg-circle lg-live"
                  >
                    <Settings size={19} />
                  </button>
                </div>

                <main ref={main} tabIndex={-1} className="app-content">
                  <PageTransition view={view}>
                    {v => (
                      <>
                        {v === 'home' && <Home onOpenNowPlaying={openNow} />}
                        {v === 'search' && <Search q={q} input={input} onInputChange={setInput} onSubmitNow={submitSearchNow} />}
                        {v === 'downloads' && <Download onOpenSettings={() => setSettings(true)} />}
                        {v === 'library' && <Library onBrowse={() => go('home')} />}
                        {v === 'playlists' && (
                          <Playlists
                            selectedId={selectedPlaylistId}
                            onSelect={setSelectedPlaylistId}
                            onBrowse={() => go('search')}
                          />
                        )}
                      </>
                    )}
                  </PageTransition>
                </main>
              </div>

              <PlayerBar onOpen={openNow} onOpenQueue={openQueue} compact={compact} />
            </div>

            <QueueDrawer open={queueOpen} onClose={closeQueue} />
            {nowOpen && <NowPlaying close={closeNow} />}
            {settings && (
              <SettingsModal
                onClose={closeSettings}
                onReplayWelcome={() => {
                  setSettings(false)
                  setWelcome(true)
                }}
              />
            )}
            {welcome && <Welcome onEnter={markWelcomeSeen} onDone={welcomeDone} />}
          </PlayerProvider>
        </LibraryProvider>
        </AuthProvider>
      </PasswordGate>
    </>
  )
}
