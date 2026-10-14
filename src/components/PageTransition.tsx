import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { View } from './Sidebar'
import { useReducedMotion } from '../hooks/useReducedMotion'

const ORDER: View[] = ['home', 'search', 'library', 'playlists', 'downloads']
const OUT = 110 // ms, selaras dengan .page--out di styles/motion.css
const IN = 260  // ms, selaras dengan .page--in

/**
 * Transisi slide antar halaman, murni CSS (transform + opacity). Halaman lama keluar lebih dulu, baru halaman baru masuk,
 * sehingga keduanya tidak pernah tampil bersamaan (tanpa tumpukan, tanpa layout shift).
 * `view` (dan item nav aktif) berubah seketika; hanya konten yang menyusul.
 * Overlay Now Playing tidak dianimasikan di sini.
 */
export default function PageTransition({ view, children }: { view: View; children: (v: View) => ReactNode }) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState<View>(view)
  const [phase, setPhase] = useState<'idle' | 'out' | 'in'>('idle')
  const dir = useRef(1)
  const timer = useRef<number>()

  useEffect(() => {
    window.clearTimeout(timer.current)
    if (view === shown) { setPhase('idle'); return }
    if (reduced || view === 'now' || shown === 'now') { setShown(view); setPhase('idle'); return }
    dir.current = ORDER.indexOf(view) >= ORDER.indexOf(shown) ? 1 : -1
    setPhase('out')
    timer.current = window.setTimeout(() => {
      setShown(view); setPhase('in')
      timer.current = window.setTimeout(() => setPhase('idle'), IN)
    }, OUT)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, reduced])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <div className={`page${phase === 'idle' ? '' : ` page--${phase}`}`} data-dir={dir.current > 0 ? 'fwd' : 'back'} aria-busy={phase === 'out' || undefined}>
      {children(shown)}
    </div>
  )
}
