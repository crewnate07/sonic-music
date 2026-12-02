import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Loader2, Moon, Pause, Play, Sun } from 'lucide-react'
import { useTheme } from '../theme/ThemeContext'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { usePlayer } from '../audio/PlayerContext'
import { useTime } from '../audio/TimeContext'
import { provider } from '../services/catalogProvider'
import { coverArt, fmt } from '../lib'
import type { Track } from '../types'
import './welcome.css'

const EXIT_MS = 520

/**
 * Curated instant fallback tracks so the editorial sleeves & optical stage
 * render with zero flicker even before iTunes API responds or while offline.
 */
const FALLBACK_TRACKS: Track[] = [
  { id: 'f-1', title: 'Midnight Glass', artist: 'Kiasmos Studio', duration: 234, hue: 12, version: 'original', src: '' },
  { id: 'f-2', title: 'Solaris Drift', artist: 'Nils Frahm Ensemble', duration: 268, hue: 208, version: 'original', src: '' },
  { id: 'f-3', title: 'Warm Horizon', artist: 'Floating Points', duration: 215, hue: 38, version: 'original', src: '' },
  { id: 'f-4', title: 'Velvet Pulse', artist: 'Four Tet Archive', duration: 198, hue: 342, version: 'original', src: '' },
]

const SPECTRUM_WEIGHTS = [
  0.22, 0.36, 0.58, 0.44, 0.76, 0.92, 0.68, 0.52, 0.84, 0.96, 0.64, 0.42,
  0.74, 0.88, 0.56, 0.38, 0.66, 0.94, 0.78, 0.48, 0.62, 0.86, 0.54, 0.34,
  0.46, 0.72, 0.58, 0.32,
]

const HERO_BARS = [24, 52, 86, 62, 98, 44, 74, 92, 58, 36, 82, 68, 96, 48, 60, 32]

export default function Welcome({ onEnter, onDone }: { onEnter: () => void; onDone: () => void }) {
  const reduced = useReducedMotion()
  const { glass, setGlass, surface, toggleSurface } = useTheme()
  const player = usePlayer()

  const [leaving, setLeaving] = useState(false)
  const [tracks, setTracks] = useState<Track[]>(FALLBACK_TRACKS)
  const [compactDock, setCompactDock] = useState(false)
  const [activeSection, setActiveSection] = useState<'optics' | 'sound' | 'material'>('optics')
  const [scrubValue, setScrubValue] = useState(42)
  const [draggingScrub, setDraggingScrub] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const loupeRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const timerRef = useRef<number>()
  const enteredRef = useRef(false)

  // Fetch live iTunes previews for real playable showcase on the landing page
  useEffect(() => {
    let alive = true
    provider
      .featured()
      .then(res => {
        if (alive && res && res.length >= 4) {
          setTracks(res.slice(0, 8))
        }
      })
      .catch(() => {
        /* Keep curated fallback sleeves cleanly */
      })
    return () => {
      alive = false
    }
  }, [])

  const enter = useCallback(() => {
    if (enteredRef.current) return
    enteredRef.current = true
    onEnter()
    setLeaving(true)
    timerRef.current = window.setTimeout(onDone, reduced ? 180 : EXIT_MS)
  }, [onEnter, onDone, reduced])

  useEffect(() => () => window.clearTimeout(timerRef.current), [])
  useEffect(() => {
    btnRef.current?.focus({ preventScroll: true })
  }, [])

  // Track scroll inside landing container for iOS 26 scroll-reactive dock + active nav anchor
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      const y = el.scrollTop
      setCompactDock(y > 300)
      if (y < 520) setActiveSection('optics')
      else if (y < 1140) setActiveSection('sound')
      else setActiveSection('material')
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [])

  // Smooth physics loop for the Hero Interactive Optical Liquid Loupe
  useEffect(() => {
    const stage = stageRef.current
    const loupe = loupeRef.current
    if (!stage || !loupe) return

    let pointerInside = false
    let targetX = 0.64
    let targetY = 0.46
    let curX = targetX
    let curY = targetY
    let raf = 0

    const onMove = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      pointerInside = true
      targetX = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width))
      targetY = Math.max(0.12, Math.min(0.88, (e.clientY - rect.top) / rect.height))
    }

    const onLeave = () => {
      pointerInside = false
    }

    const tick = (now: number) => {
      if (!pointerInside && !reduced) {
        // Gentle figure-eight autonomous sweep across typography & artwork sleeves
        const t = now * 0.00055
        targetX = 0.54 + Math.sin(t) * 0.28
        targetY = 0.50 + Math.sin(t * 2) * 0.16
      }
      const ease = reduced ? 1 : 0.11
      curX += (targetX - curX) * ease
      curY += (targetY - curY) * ease

      const rect = stage.getBoundingClientRect()
      loupe.style.setProperty('--lx', `${(curX * rect.width).toFixed(1)}px`)
      loupe.style.setProperty('--ly', `${(curY * rect.height).toFixed(1)}px`)
      raf = requestAnimationFrame(tick)
    }

    stage.addEventListener('pointermove', onMove, { passive: true })
    stage.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerleave', onLeave)
    }
  }, [reduced])

  const showcaseTracks = useMemo(() => tracks.slice(0, 4), [tracks])
  const heroSleeves = useMemo(() => tracks.slice(0, 3), [tracks])
  const dockTrack = player.track ?? tracks[0]

  const handlePlayTrack = useCallback(
    (t: Track) => {
      if (player.track?.id === t.id) {
        player.toggle()
        return
      }
      if (t.src) {
        player.play(t, tracks)
      } else {
        // If fallback track has no audio URL (offline), jump smoothly into app
        enter()
      }
    },
    [player, tracks, enter],
  )

  const handleHeroPreview = useCallback(() => {
    const playable = tracks.find(t => Boolean(t.src))
    if (!playable) {
      enter()
      return
    }
    if (player.track?.id === playable.id) {
      player.toggle()
    } else {
      player.play(playable, tracks)
    }
  }, [tracks, player, enter])

  const scrollToSection = (id: string) => {
    const container = scrollRef.current
    const target = container?.querySelector<HTMLElement>(`#${id}`)
    if (container && target) {
      const top =
        target.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        92
      container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    }
  }

  const { time, duration } = useTime()
  const progressPct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0

  return (
    <div
      ref={scrollRef}
      role="dialog"
      aria-modal="true"
      aria-label="Sonic — Sound, bent through light"
      data-surface={surface}
      className={`landing${leaving ? ' landing--leaving' : ''}`}
    >
      {/* FLOATING TOP LIQUID GLASS NAVIGATION CAPSULE (Chrome Layer) */}
      <div className="landing__nav-wrap">
        <nav className="landing__nav lg-pill" aria-label="Landing navigation">
          <a
            href="#optics"
            onClick={e => {
              e.preventDefault()
              scrollToSection('optics')
            }}
            className="landing__brand"
          >
            <span className="landing__mark" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>Sonic</span>
          </a>

          <div className="landing__anchors">
            {(
              [
                ['optics', 'Optics'],
                ['sound', 'Curated'],
                ['material', 'Material'],
              ] as const
            ).map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                data-active={activeSection === id}
                onClick={e => {
                  e.preventDefault()
                  scrollToSection(id)
                }}
                className="landing__anchor"
              >
                {label}
              </a>
            ))}
          </div>

          <div className="landing__nav-actions">
            <button
              type="button"
              role="switch"
              aria-checked={glass}
              aria-label="Toggle Liquid Glass optics"
              onClick={() => setGlass(!glass)}
              className="landing__icon-btn"
              title="Toggle True Liquid Glass vs Classic"
            >
              <span className="landing__glass-dot" data-on={glass} aria-hidden="true" />
              <span className="hidden sm:inline">Glass {glass ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              aria-label={surface === 'light' ? 'Switch to dark surface' : 'Switch to light surface'}
              onClick={toggleSurface}
              className="landing__icon-btn landing__icon-btn--sq"
              title={surface === 'light' ? 'Dark OLED Surface' : 'Daylight Surface'}
            >
              {surface === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            <button type="button" onClick={enter} className="landing__enter-sm">
              Enter <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </nav>
      </div>

      {/* MAIN SCROLLABLE CONTENT LAYER (Pure, crisp, zero glass-on-glass) */}
      <div className="landing__container">
        {/* CHAPTER 1: EDITORIAL HERO + INTERACTIVE OPTICAL LIQUID LOUPE */}
        <section id="optics" className="landing__hero">
          <div className="landing__hero-head">
            <div>
              <div className="landing__kicker font-mono-tech">
                <span className="landing__kicker-dot" aria-hidden="true" />
                <span>Sonic Audio · Optical Edition</span>
              </div>
              <h1 className="landing__h1">
                Sound, bent
                <br />
                through <span className="font-serif-accent">light.</span>
              </h1>
            </div>

            <div className="landing__hero-side">
              <p className="landing__lead">
                A minimalist web music player sculpted around authentic Liquid Glass — solid artwork
                and razor-sharp type beneath, optically refracting controls floating above.
              </p>
              <div className="landing__cta-row">
                <button ref={btnRef} type="button" onClick={enter} className="landing__btn-primary">
                  Enter Sonic <ArrowRight size={17} aria-hidden="true" />
                </button>
                <button type="button" onClick={handleHeroPreview} className="landing__btn-glass lg-pill">
                  {player.playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                  <span>{player.playing ? 'Pause Preview' : 'Play Live Preview'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* INTERACTIVE OPTICAL STAGE */}
          <div ref={stageRef} className="optical-stage" aria-label="Interactive Liquid Glass refraction stage">
            <div className="optical-stage__grid" aria-hidden="true" />

            <div className="optical-stage__meta font-mono-tech">
              <span>LAYER 01 · CONTENT CANVAS</span>
              <span>{glass ? 'REFRACTION · CONVEX MENISCUS ACTIVE' : 'CLASSIC · SOLID SURFACE'}</span>
            </div>

            <div className="optical-stage__canvas">
              <div className="optical-stage__poster">
                <div className="optical-stage__bigtype">
                  <span>PURE</span>
                  <span>OPTICS.</span>
                </div>
                <div className="optical-stage__bars" aria-hidden="true">
                  {HERO_BARS.map((h, i) => (
                    <i key={i} style={{ height: `${h}%` }} />
                  ))}
                </div>
              </div>

              <div className="optical-stage__sleeves">
                {heroSleeves.map(t => (
                  <div key={t.id} className="optical-sleeve">
                    <img src={t.artwork || coverArt(t.hue, t.title)} alt={`${t.title} — ${t.artist}`} />
                  </div>
                ))}
              </div>
            </div>

            <div className="optical-stage__foot font-mono-tech">
              <span>Move cursor across the canvas to bend light &amp; typography in real time</span>
              <span>01 / 24-BIT WEB AUDIO</span>
            </div>

            {/* REAL OPTICAL LIQUID GLASS LOUPE */}
            <div ref={loupeRef} className="lg-loupe" aria-hidden="true" />
          </div>
        </section>

        {/* CHAPTER 2: CURATED SOUND INDEX (Scroll under floating Liquid Glass pills) */}
        <section id="sound" className="landing__section">
          <div className="section-head">
            <div>
              <div className="section-eyebrow font-mono-tech">01 / Curated Index</div>
              <h2 className="section-title">Scroll beneath the glass.</h2>
            </div>
            <p className="section-sub">
              Every album sleeve stays crisp and unobstructed on the content layer. Watch the
              floating navigation and player pills refract their colors as you scroll past.
            </p>
          </div>

          <div className="sleeve-grid">
            {showcaseTracks.map((t, i) => {
              const active = player.track?.id === t.id && player.playing
              return (
                <button
                  key={t.id}
                  type="button"
                  data-active={active}
                  onClick={() => handlePlayTrack(t)}
                  className="sleeve-card"
                >
                  <div className="sleeve-card__art">
                    <img src={t.artwork || coverArt(t.hue, t.title)} alt={t.title} />
                    <span className="sleeve-card__play lg-circle" aria-hidden="true">
                      {active ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
                    </span>
                  </div>
                  <div className="sleeve-card__meta">
                    <div className="min-w-0">
                      <p className="sleeve-card__title">{t.title}</p>
                      <p className="sleeve-card__artist">{t.artist}</p>
                    </div>
                    <span className="sleeve-card__idx font-mono-tech">
                      {String(i + 1).padStart(2, '0')} · {fmt(t.duration)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* CHAPTER 3: MATERIAL & TACTILE SCRUBBER LAB */}
        <section id="material" className="landing__section">
          <div className="section-head">
            <div>
              <div className="section-eyebrow font-mono-tech">02 / Architecture</div>
              <h2 className="section-title">Two layers. Zero noise.</h2>
            </div>
            <p className="section-sub">
              No artificial neon blobs or glass-on-glass muddiness. Every surface earns its place
              through physical optical hierarchy.
            </p>
          </div>

          <div className="lab-grid">
            <div className="spec-list">
              <div className="spec-row">
                <span className="spec-row__num font-mono-tech">01</span>
                <div>
                  <h3>Chrome floats, content stays sharp</h3>
                  <p>
                    Navigation capsules, transport controls, and popovers float in a dedicated glass
                    stratum above full-bleed artwork and tabular tracklists.
                  </p>
                </div>
              </div>
              <div className="spec-row">
                <span className="spec-row__num font-mono-tech">02</span>
                <div>
                  <h3>Meniscus edge refraction</h3>
                  <p>
                    Convex normal displacement maps bend background pixels along curved rims while
                    keeping the center crystal-clear for effortless legibility.
                  </p>
                </div>
              </div>
              <div className="spec-row">
                <span className="spec-row__num font-mono-tech">03</span>
                <div>
                  <h3>Tactile spring physics</h3>
                  <p>
                    Drag the scrubber beside this note — its solid pill stretches into clear
                    refracting glass under your finger, mirroring iOS 26 tactile controls.
                  </p>
                </div>
              </div>
            </div>

            {/* LIVE INTERACTIVE LIQUID GLASS SCRUBBER DEMO */}
            <div className="lab-bench">
              <div className="lab-bench__top font-mono-tech">
                <span>TACTILE SCRUBBER LAB</span>
                <span>{scrubValue}% · {draggingScrub ? 'OPTICAL LENS ENGAGED' : 'DRAG THUMB'}</span>
              </div>

              <div className="lab-spectrum" aria-hidden="true">
                {SPECTRUM_WEIGHTS.map((w, idx) => {
                  const pct = ((idx + 1) / SPECTRUM_WEIGHTS.length) * 100
                  const lit = pct <= scrubValue
                  const pulse = draggingScrub ? Math.sin(idx * 0.7 + scrubValue * 0.2) * 10 : 0
                  const height = Math.max(14, Math.min(96, Math.round(w * 88 + pulse)))
                  return (
                    <span
                      key={idx}
                      className="lab-spectrum__bar"
                      data-lit={lit}
                      style={{ height: `${height}%`, opacity: lit ? 1 : 0.24 }}
                    />
                  )
                })}
              </div>

              <div className="lab-scrubber-wrap">
                <div className="lab-scrubber-track">
                  <div className="lab-scrubber-rail">
                    <div className="lab-scrubber-fill" style={{ width: `${scrubValue}%` }} />
                  </div>
                  <div
                    className="lab-scrubber-thumb"
                    data-dragging={draggingScrub}
                    style={{ left: `${scrubValue}%` }}
                    aria-hidden="true"
                  />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={scrubValue}
                    aria-label="Interactive Liquid Glass scrubber demonstration"
                    onPointerDown={() => setDraggingScrub(true)}
                    onPointerUp={() => setDraggingScrub(false)}
                    onPointerCancel={() => setDraggingScrub(false)}
                    onBlur={() => setDraggingScrub(false)}
                    onChange={e => {
                      const v = Number(e.target.value)
                      setScrubValue(v)
                      if (duration > 0) {
                        player.seek((v / 100) * duration)
                      }
                    }}
                    className="lab-scrubber-input"
                  />
                </div>
                <div className="lab-scrubber-labels font-mono-tech">
                  <span>{duration > 0 ? fmt(time) : '0:00'}</span>
                  <span>Hold &amp; drag to morph thumb into clear glass</span>
                  <span>{duration > 0 ? fmt(duration) : '0:30'}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CHAPTER 4: CLOSING CURTAIN */}
        <section className="landing__closing">
          <div className="section-eyebrow font-mono-tech">03 / Enter Workspace</div>
          <h2 className="landing__closing-h2">
            Listen without the <span className="font-serif-accent">clutter.</span>
          </h2>
          <div className="landing__cta-row">
            <button type="button" onClick={enter} className="landing__btn-primary">
              Open Sonic Player <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleSurface}
              className="landing__btn-glass lg-pill"
            >
              {surface === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              <span>Preview {surface === 'light' ? 'Dark OLED' : 'Daylight'} Mode</span>
            </button>
          </div>

          <footer className="landing__footer font-mono-tech">
            <span>SONIC MUSIC · TRUE LIQUID GLASS</span>
            <span>ITUNES PREVIEW + YOUTUBE AUDIO BRIDGE</span>
          </footer>
        </section>
      </div>

      {/* PERSISTENT FLOATING BOTTOM LIQUID GLASS MINI-PLAYER DOCK (Scroll-Reactive) */}
      <div className="landing__dock-wrap">
        <div className={`landing__dock lg-pill${compactDock ? ' landing__dock--compact' : ''}`}>
          <div className="landing__dock-art">
            {dockTrack && (
              <img
                src={dockTrack.artwork || coverArt(dockTrack.hue, dockTrack.title)}
                alt={dockTrack.title}
              />
            )}
          </div>

          <div className="landing__dock-info">
            <p className="landing__dock-title">
              {player.playing && (
                <span className="landing__eq" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
              {dockTrack?.title ?? 'Ready to listen'}
            </p>
            <p className="landing__dock-sub">
              {player.error ?? dockTrack?.artist ?? 'Tap play for an instant preview'}
            </p>
          </div>

          <button
            type="button"
            aria-label={player.playing ? 'Pause preview' : 'Play preview'}
            onClick={() => (dockTrack ? handlePlayTrack(dockTrack) : handleHeroPreview())}
            className="landing__dock-play"
          >
            {player.loading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : player.playing ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" />
            )}
          </button>

          {!compactDock && (
            <button type="button" onClick={enter} className="landing__dock-open">
              Open <ArrowUpRight size={13} aria-hidden="true" />
            </button>
          )}

          {progressPct > 0 && (
            <div className="landing__dock-progress" aria-hidden="true">
              <i style={{ width: `${progressPct}%` }} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
