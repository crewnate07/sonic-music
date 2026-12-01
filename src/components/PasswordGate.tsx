import { useEffect, useState } from 'react'
import { ArrowRight, Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react'
import { useTheme } from '../theme/ThemeContext'
import { SonicLogo } from './SonicLogo'
import './password-gate.css'

const CORRECT_PASSWORD = 'sonic2026' // Ganti password ini

const WAVE_HEIGHTS = [
  24, 42, 68, 36, 86, 54, 96, 62, 44, 78, 92, 48, 32, 74, 88, 56,
  40, 82, 98, 60, 38, 70, 50, 90, 46, 30, 64, 42, 26,
]

export function PasswordGate({ children }: { children: React.ReactNode }) {
  const { glass, setGlass, surface, toggleSurface } = useTheme()
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [error, setError] = useState('')
  const [shake, setShake] = useState(false)

  useEffect(() => {
    const auth = sessionStorage.getItem('sonic_auth')
    if (auth === 'true') {
      setAuthenticated(true)
    }
  }, [])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (password === CORRECT_PASSWORD) {
      sessionStorage.setItem('sonic_auth', 'true')
      setAuthenticated(true)
    } else {
      setError('Incorrect access key. Please try again.')
      setPassword('')
      setShake(false)
      requestAnimationFrame(() => setShake(true))
    }
  }

  if (authenticated) {
    return <>{children}</>
  }

  return (
    <div className="pg" data-surface={surface}>
      {/* Layer 01: Crisp architectural grid + acoustic waveform refracting behind the glass */}
      <div className="pg__grid" aria-hidden="true" />
      <div className="pg__backdrop" aria-hidden="true">
        <div className="pg__monument">SONIC</div>
        <div className="pg__wave">
          {WAVE_HEIGHTS.map((h, idx) => (
            <i key={idx} style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>

      {/* Floating top controls */}
      <div className="pg__top">
        <div className="pg__top-pill pg__glass-pill">
          <Lock size={12} aria-hidden="true" />
          <span>Private Vault</span>
        </div>

        <div className="pg__top-controls pg__glass-pill">
          <button
            type="button"
            role="switch"
            aria-checked={glass}
            aria-label="Toggle Liquid Glass"
            onClick={() => setGlass(!glass)}
            className="pg__mini-btn"
          >
            <span className="pg__dot" data-on={glass} aria-hidden="true" />
            <span>Glass {glass ? 'On' : 'Off'}</span>
          </button>
          <button
            type="button"
            aria-label={surface === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            onClick={toggleSurface}
            className="pg__mini-btn pg__mini-btn--sq"
          >
            {surface === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </div>

      {/* Layer 02: Floating True Liquid Glass Vault Card */}
      <div
        className={`pg__card${shake ? ' pg__card--shake' : ''}`}
        onAnimationEnd={() => setShake(false)}
      >
        <div className="pg__brand-row">
          <div className="pg__brand">
            <SonicLogo size={26} />
            <span>Sonic</span>
          </div>
          <span className="pg__badge">ACCESS 01</span>
        </div>

        <h1 className="pg__title">
          Private <em>access.</em>
        </h1>
        <p className="pg__sub">
          Enter your access key to unlock the Sonic optical music player &amp; archive.
        </p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="password" className="pg__field-label">
            Access Key
          </label>
          <div className="pg__input-wrap" data-error={Boolean(error)}>
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (error) setError('')
              }}
              placeholder="Enter password"
              className="pg__input"
              autoComplete="current-password"
              autoFocus
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword(v => !v)}
              className="pg__eye"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {error && <p className="pg__error" role="alert">{error}</p>}

          <button type="submit" className="pg__submit">
            <span>Unlock Sonic</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </form>

        <div className="pg__foot">
          <span>Personal Use Only</span>
          <span>Session Auth</span>
        </div>
      </div>
    </div>
  )
}
