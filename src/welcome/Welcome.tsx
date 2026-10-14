import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { useTheme } from '../theme/ThemeContext'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { TextMorph } from '../components/ui/text-morph'
import './welcome.css'

const GREETINGS = [
  'Hello',       // English
  'Halo',        // Indonesian
  'こんにちは',    // Japanese
  'Hola',        // Spanish
  'Bonjour',     // French
  '안녕하세요',    // Korean
  'Ciao',        // Italian
  'Salam',       // Malay
  'Hej',         // Swedish
  'Привет',      // Russian
  'مرحبا',       // Arabic
  'Olá',         // Portuguese
  'Hallo',       // German
  'Szia',        // Hungarian
  'Sawubona',    // Zulu
  'Namaste',     // Hindi
  '你好',        // Chinese
  'Γειά σου',    // Greek
]

const EXIT_MS = 650

export default function Welcome({ onEnter, onDone }: { onEnter: () => void; onDone: () => void }) {
  const reduced = useReducedMotion()
  const { glass, setGlass } = useTheme()
  const [leaving, setLeaving] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const startY = useRef(0)
  const timer = useRef<number>()
  const entered = useRef(false)

  const enter = useCallback(() => {
    if (entered.current) return
    entered.current = true
    onEnter(); setLeaving(true)
    timer.current = window.setTimeout(onDone, reduced ? 220 : EXIT_MS)
  }, [onEnter, onDone, reduced])

  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => { btn.current?.focus({ preventScroll: true }) }, [])
  return (
    <div
      role="dialog" aria-modal="true" aria-label="Selamat datang di Sonic"
      className={`welcome${leaving ? ' welcome--leaving' : ''}`}
      onWheel={e => { if (e.deltaY > 24) enter() }}
      onTouchStart={e => { startY.current = e.touches[0].clientY }}
      onTouchEnd={e => { if (startY.current - e.changedTouches[0].clientY > 60) enter() }}
    >
      <div className="welcome__bg" aria-hidden="true">
        <span className="blob blob--a" /><span className="blob blob--b" /><span className="blob blob--c" />
        <span className="ring" /><span className="welcome__veil" />
      </div>

      <div className="welcome__top rise" style={{ '--d': '.1s' } as React.CSSProperties}>
        <span className="brand-dot" aria-hidden="true" /><span className="brand-word">Sonic</span>
        <button type="button" role="switch" aria-label="Liquid Glass" aria-checked={glass} onClick={() => setGlass(!glass)} className="welcome__glass">
          <Sparkles size={15} aria-hidden="true" /><span>Liquid Glass</span><b>{glass ? 'ON' : 'OFF'}</b>
        </button>
      </div>

      <div className="welcome__center">
        <h1 className="sr-only">Sonic. Feel every frequency.</h1>
        <div className="rise" style={{ '--d': '.25s' } as React.CSSProperties} aria-hidden="true">
          <TextMorph className="greet">{GREETINGS}</TextMorph>
        </div>
        <p className="tagline rise" style={{ '--d': '.55s' } as React.CSSProperties}>Feel every frequency.</p>
        <div className="rise" style={{ '--d': '.8s' } as React.CSSProperties}>
          <button ref={btn} onClick={enter} className="enter-btn">
            Enter Sonic <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="scroll-hint rise" style={{ '--d': '1.1s' } as React.CSSProperties} aria-hidden="true">
        <span>Scroll</span><i className="scroll-hint__line"><b /></i>
      </div>
    </div>
  )
}
