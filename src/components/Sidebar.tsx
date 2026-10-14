import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Download, Home, Library, ListMusic, Search, Settings, type LucideIcon } from 'lucide-react'
export type View = 'home' | 'search' | 'library' | 'playlists' | 'downloads' | 'now'
const items: [View, string, LucideIcon][] = [['home', 'Home', Home], ['search', 'Search', Search], ['downloads', 'Downloads', Download], ['library', 'Library', Library], ['playlists', 'Playlists', ListMusic]]
const item = 'nav-item relative z-[1] flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:px-1 max-md:text-[10px]'

type Box = { x: number; y: number; w: number; h: number }
const same = (a: Box | null, b: Box | null) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)

/* .nav-shell = kotak tetap. Classic: shell solid. Glass: shell transparan, .surface-pill di dalamnya menjadi pil melayang.
   .nav-ind = lensa kaca yang meluncur (pegas) dan berubah bentuk saat pindah item; hanya terlihat pada mode Liquid Glass.
   Settings adalah item navigasi tersendiri (bukan hanya ikon kecil di header) agar toggle Liquid Glass mudah ditemukan, terutama di HP. */
export default function Sidebar({ view, go, onSettings }: { view: View; go: (v: View) => void; onSettings: () => void }) {
  const pill = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Box | null>(null)
  const [moving, setMoving] = useState(false)
  const first = useRef(true); const timer = useRef<number>()

  const measure = useCallback(() => {
    const root = pill.current; const el = root?.querySelector<HTMLElement>('[aria-current="true"]')
    const next = el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null
    setBox(prev => (same(prev, next) ? prev : next))
  }, [])

  useLayoutEffect(() => {
    measure()
    if (first.current) { first.current = false; return }
    setMoving(true); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setMoving(false), 650)
  }, [view, measure])

  // Ukur ulang saat ukuran pil berubah (rotasi layar, breakpoint md, font selesai dimuat)
  useEffect(() => {
    const root = pill.current; if (!root) return
    const ro = new ResizeObserver(measure); ro.observe(root)
    return () => { ro.disconnect(); window.clearTimeout(timer.current) }
  }, [measure])

  return (
    <nav aria-label="Navigasi utama" className="nav-shell fixed z-40 max-md:inset-x-0 md:inset-y-0 md:w-60 md:p-2 max-md:px-2 max-md:py-1">
      <div ref={pill} className="surface-pill relative flex w-full max-md:justify-around max-md:px-1 md:h-fit md:flex-col md:gap-1 md:p-3">
        {box && <span aria-hidden="true" className="nav-ind" data-moving={moving || undefined}
          style={{ '--x': `${box.x}px`, '--y': `${box.y}px`, '--w': `${box.w}px`, '--h': `${box.h}px` } as CSSProperties} />}
        <div className="mb-6 hidden items-center gap-2 text-xl font-bold tracking-tight md:flex">
          <span className="h-3 w-3 rounded-full bg-gradient-to-br from-accent to-volt shadow-[0_0_14px] shadow-volt" />Sonic
        </div>
        {items.map(([v, label, I]) => (
          <button key={v} onClick={() => go(v)} aria-current={view === v}
            className={`${item} ${view === v ? 'text-white' : 'text-white/60 hover:text-white'}`}>
            <I size={20} />{label}
          </button>
        ))}
        <button onClick={onSettings} aria-haspopup="dialog" className={`${item} text-white/60 hover:text-white md:mt-3 md:border-t md:border-white/10 md:pt-3`}>
          <Settings size={20} />Settings
        </button>
      </div>
    </nav>
  )
}
