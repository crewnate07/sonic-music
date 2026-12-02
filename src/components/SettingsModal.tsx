import { useEffect, useRef, useState } from 'react'
import { Check, KeyRound, Loader2, LogIn, LogOut, Monitor, Moon, RefreshCw, RotateCcw, ShieldCheck, Sun, Trash2, X } from 'lucide-react'
import { useTheme, type SurfacePref } from '../theme/ThemeContext'
import { useLibrary } from '../state/LibraryContext'
import { useAuth } from '../state/AuthContext'
import { usePlayer } from '../audio/PlayerContext'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useLens } from '../hooks/useLens'
import {
  clearMatchCache,
  getMatchCacheCount,
  getYouTubeApiKey,
  saveYouTubeApiKey,
} from '../services/youtubeEngine'
import { SonicLogo } from './SonicLogo'

const SURFACES: { id: SurfacePref; label: string; Icon: typeof Sun }[] = [
  { id: 'light', label: 'Daylight', Icon: Sun },
  { id: 'dark', label: 'Dark OLED', Icon: Moon },
  { id: 'auto', label: 'Auto', Icon: Monitor },
]

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / Pause'],
  ['← / →', 'Seek ±5s'],
  ['/', 'Search'],
  ['L', 'Like track'],
  ['⇧ N', 'Now Playing'],
]

export default function SettingsModal({ onClose, onReplayWelcome }: { onClose: () => void; onReplayWelcome: () => void }) {
  const { glass, setGlass, surfacePref, setSurfacePref } = useTheme()
  const lib = useLibrary()
  const auth = useAuth()
  const player = usePlayer()
  const box = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const seg = useLens(surfacePref)
  const [closing, setClosing] = useState(false)
  const hasBuiltInKey = Boolean((import.meta.env.VITE_YOUTUBE_API_KEY || '').trim())
  const [ytKey, setYtKey] = useState(() => (hasBuiltInKey ? '' : getYouTubeApiKey()))
  const [savedNotice, setSavedNotice] = useState(false)
  const [cacheCount, setCacheCount] = useState(() => getMatchCacheCount())

  const closingRef = useRef(false)
  const t = useRef<number>()

  const requestClose = () => {
    if (closingRef.current) return
    closingRef.current = true
    if (reduced) { onClose(); return }
    setClosing(true)
    t.current = window.setTimeout(onClose, 180)
  }
  const closeRef = useRef(requestClose); closeRef.current = requestClose
  useEffect(() => () => window.clearTimeout(t.current), [])

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const root = box.current!
    const items = () => [...root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')]
    ;(items().find(b => b.getAttribute('role') === 'switch') ?? items()[0])?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return }
      if (e.key !== 'Tab') return
      const f = items(); if (!f.length) return
      const first = f[0], last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus() }
  }, [])

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault()
    saveYouTubeApiKey(ytKey)
    player.refreshYouTubeConfig()
    setSavedNotice(true)
    window.setTimeout(() => setSavedNotice(false), 1800)
  }

  return (
    <div
      className={`scrim${closing ? ' scrim--out' : ''} fixed inset-0 z-[60] grid place-items-end p-3 sm:place-items-center`}
      onMouseDown={e => { if (e.target === e.currentTarget) requestClose() }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="settings-sheet lg-sheet lg-live modal-in"
      >
        <div className="settings-sheet__head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <SonicLogo size={24} />
            <h2 id="settings-title" className="settings-sheet__title">Settings</h2>
          </div>
          <button type="button" onClick={requestClose} aria-label="Close settings" className="picker__close">
            <X size={17} />
          </button>
        </div>

        {/* Surface Mode: Daylight / Dark OLED / Auto */}
        <section className="settings-block" aria-label="Surface theme">
          <div className="settings-block__label">
            <span className="mono">Surface</span>
            <span className="mono">{surfacePref === 'auto' ? 'Matches OS' : surfacePref === 'dark' ? 'OLED Black' : 'Alabaster'}</span>
          </div>
          <div ref={seg.ref} className="seg seg--full" role="tablist" aria-label="Surface mode">
            {seg.style && (
              <span
                className="nav-lens"
                data-moving={seg.moving || undefined}
                style={seg.style}
                aria-hidden="true"
              />
            )}
            {SURFACES.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                className="seg__btn seg__btn--flex"
                aria-selected={surfacePref === id}
                data-current={surfacePref === id}
                onClick={() => setSurfacePref(id)}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* True Liquid Glass Switch */}
        <section className="settings-row" aria-labelledby="glass-label">
          <div style={{ minWidth: 0, flex: 1 }}>
            <p id="glass-label" className="settings-row__title">True Liquid Glass</p>
            <p id="glass-desc" className="settings-row__desc">
              Optical meniscus refraction &amp; reactive specular rims. Turn off for solid Classic chrome.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={glass}
            aria-labelledby="glass-label"
            aria-describedby="glass-desc"
            onClick={() => setGlass(!glass)}
            className="ios-switch"
            data-on={glass}
          >
            <span className="ios-switch__thumb" aria-hidden="true" />
          </button>
        </section>

        {/* YouTube Music Account Sync (Google OAuth 2.0 + PKCE + Encrypted HttpOnly Cookie) */}
        <section className="settings-api" aria-label="YouTube Music Google Sync">
          <div className="settings-block__label">
            <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <ShieldCheck size={12} aria-hidden="true" /> YouTube Music Sync
            </span>
            <span className="mono" style={{ color: auth.user ? '#16a34a' : 'var(--ink-3)' }}>
              {auth.user ? 'Connected' : auth.configured ? 'Read-Only OAuth' : 'Needs Setup'}
            </span>
          </div>

          {auth.user ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {auth.user.picture && (
                  <img
                    src={auth.user.picture}
                    alt=""
                    referrerPolicy="no-referrer"
                    style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                  />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <p className="settings-row__title" style={{ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {auth.user.name}
                  </p>
                  <p className="settings-row__desc" style={{ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {auth.ytLiked.length} liked music · {auth.ytPlaylists.length} playlists synced
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-glass lg-pill lg-live"
                  style={{ height: 34, padding: '0 13px', fontSize: '0.76rem' }}
                  disabled={auth.ytSyncing}
                  onClick={() => void auth.syncYouTube(true)}
                >
                  {auth.ytSyncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  {auth.ytSyncing ? 'Syncing…' : 'Sync now'}
                </button>
                <button
                  type="button"
                  className="btn-glass lg-pill lg-live"
                  style={{ height: 34, padding: '0 13px', fontSize: '0.76rem', color: 'var(--accent)' }}
                  onClick={() => void auth.logout()}
                >
                  <LogOut size={13} /> Sign out
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 8 }}>
              <p className="settings-row__desc" style={{ margin: 0, flex: 1 }}>
                {auth.configured
                  ? 'Sign in with Google (read-only) to sync Liked Music, Playlists & personalize your queue.'
                  : 'Set GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in Vercel to enable Google Sign-In.'}
              </p>
              <button
                type="button"
                className="btn-solid"
                disabled={!auth.configured || auth.loading}
                style={{ height: 36, padding: '0 14px', fontSize: '0.78rem', flexShrink: 0, opacity: auth.configured ? 1 : 0.45 }}
                onClick={auth.login}
              >
                <LogIn size={14} aria-hidden="true" /> Sign in
              </button>
            </div>
          )}
        </section>

        {/* Full-Track Playback Engine (API key hidden when pre-configured in production) */}
        <section className="settings-api" aria-label="Full-track audio engine">
          <div className="settings-block__label">
            <span className="mono">Full-Track Engine · YouTube IFrame</span>
            <span className="mono" style={{ color: player.hasYouTubeKey ? '#16a34a' : 'var(--ink-3)' }}>
              {player.hasYouTubeKey ? 'Active' : '30s Preview'}
            </span>
          </div>
          {!hasBuiltInKey && (
            <form className="settings-api__form" onSubmit={handleSaveKey}>
              <label className="settings-api__input">
                <KeyRound size={14} aria-hidden="true" />
                <input
                  type="password"
                  value={ytKey}
                  onChange={e => setYtKey(e.target.value)}
                  placeholder="YouTube Data API v3 key (free)"
                  aria-label="YouTube Data API v3 Key"
                  autoComplete="off"
                />
              </label>
              <button type="submit" className="picker__create" style={{ height: 38 }}>
                {savedNotice ? <><Check size={14} /> Saved</> : 'Save'}
              </button>
            </form>
          )}
          <div className="settings-api__meta">
            <span>
              {hasBuiltInKey
                ? 'Official full-track streaming & micro-genre radio active.'
                : 'Auto-matches songs to official YouTube audio & caches matches locally.'}
            </span>
            {cacheCount > 0 && (
              <button
                type="button"
                className="dl-text-btn"
                onClick={() => {
                  clearMatchCache()
                  setCacheCount(0)
                }}
              >
                <Trash2 size={12} style={{ display: 'inline', marginRight: 4 }} />
                Clear cache ({cacheCount})
              </button>
            )}
          </div>
        </section>

        {/* Replay Landing Showcase */}
        <section className="settings-row">
          <div style={{ minWidth: 0, flex: 1 }}>
            <p className="settings-row__title">Optical Landing Page</p>
            <p className="settings-row__desc">Revisit the interactive refraction showcase.</p>
          </div>
          <button
            type="button"
            onClick={onReplayWelcome}
            className="btn-glass lg-pill lg-live"
            style={{ height: 36, padding: '0 14px', fontSize: '0.78rem' }}
          >
            <RotateCcw size={13} aria-hidden="true" /> Replay
          </button>
        </section>

        {/* Keyboard Shortcuts Reference */}
        <section className="settings-shortcuts" aria-label="Keyboard shortcuts">
          <p className="settings-block__label mono" style={{ marginBottom: 10 }}>
            <span>Shortcuts</span>
            <span>Desktop</span>
          </p>
          <div className="shortcut-grid">
            {SHORTCUTS.map(([key, desc]) => (
              <div key={key} className="shortcut-item">
                <kbd className="mono">{key}</kbd>
                <span>{desc}</span>
              </div>
            ))}
          </div>
        </section>

        <footer className="settings-sheet__foot mono">
          <span>
            {lib.liked.length} liked · {lib.playlists.length} playlists · {lib.recent.length} recent
          </span>
          <span>Stored locally</span>
        </footer>
      </div>
    </div>
  )
}
