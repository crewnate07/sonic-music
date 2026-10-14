import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Sparkles, X } from 'lucide-react'
import { useTheme } from '../theme/ThemeContext'
import { useReducedMotion } from '../hooks/useReducedMotion'

export default function SettingsModal({ onClose, onReplayWelcome }: { onClose: () => void; onReplayWelcome: () => void }) {
  const { glass, setGlass } = useTheme()
  const box = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const [closing, setClosing] = useState(false)
  const closingRef = useRef(false); const t = useRef<number>()
  // Animasi keluar 180ms (selaras .scrim--out di motion.css) sebelum benar-benar ditutup
  const requestClose = () => {
    if (closingRef.current) return
    closingRef.current = true
    if (reduced) { onClose(); return }
    setClosing(true); t.current = window.setTimeout(onClose, 180)
  }
  const closeRef = useRef(requestClose); closeRef.current = requestClose
  useEffect(() => () => window.clearTimeout(t.current), [])

  // Fokus masuk ke dialog, Escape menutup, Tab berputar di dalam dialog, fokus kembali ke pemicu saat ditutup
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const root = box.current!
    const items = () => [...root.querySelectorAll<HTMLElement>('button:not([disabled])')]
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

  return (
    <div className={`scrim${closing ? ' scrim--out' : ''} fixed inset-0 z-[60] grid place-items-end p-3 sm:place-items-center`} onMouseDown={e => { if (e.target === e.currentTarget) requestClose() }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="settings-title" className="surface-modal modal-in relative w-full max-w-md rounded-3xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="settings-title" className="text-lg font-semibold">Pengaturan</h2>
          <button onClick={requestClose} aria-label="Tutup pengaturan" className="ctl rounded-full p-2 text-white/70 hover:bg-white/10"><X size={18} /></button>
        </div>

        {/* Kartu utama: toggle Liquid Glass. Besar, berlabel ON/OFF di dalam saklar, dan langsung mengubah tampilan. */}
        <section aria-labelledby="glass-label" className="glass-setting rounded-2xl p-4" data-on={glass}>
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent to-volt text-white"><Sparkles size={20} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <p id="glass-label" className="text-base font-semibold">Liquid Glass</p>
              <p id="glass-desc" className="mt-0.5 text-sm text-white/70">Panel kaca translusen dengan blur dan kilau cahaya. Matikan untuk Classic Mode yang solid dan lebih ringan.</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm text-white/80">Mode saat ini: <strong className="font-semibold text-white">{glass ? 'Liquid Glass' : 'Classic'}</strong></p>
            <button role="switch" aria-checked={glass} aria-labelledby="glass-label" aria-describedby="glass-desc" onClick={() => setGlass(!glass)}
              className={`switch-track relative h-9 w-[4.25rem] shrink-0 rounded-full transition-colors ${glass ? 'bg-accent' : 'bg-white/25'}`}>
              <span aria-hidden="true" className={`absolute top-1/2 -translate-y-1/2 text-[11px] font-bold tracking-wide text-white ${glass ? 'left-3' : 'right-3'}`}>{glass ? 'ON' : 'OFF'}</span>
              <span aria-hidden="true" className={`absolute left-1 top-1 h-7 w-7 rounded-full bg-white shadow-md transition-transform ${glass ? 'translate-x-[2rem]' : ''}`} />
            </button>
          </div>
        </section>

        <div className="mt-3 flex items-center gap-3 py-2">
          <RotateCcw size={20} className="shrink-0 text-volt" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Layar sambutan</p>
            <p className="text-sm text-white/65">Putar ulang animasi pembuka Sonic.</p>
          </div>
          <button onClick={onReplayWelcome} className="ctl rounded-full bg-white/10 px-4 py-1.5 text-sm font-medium hover:bg-white/15">Putar ulang</button>
        </div>
        <p className="pt-1 text-xs text-white/55">Pilihan tema disimpan di perangkat ini.</p>
      </div>
    </div>
  )
}
