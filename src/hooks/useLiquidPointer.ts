import { useEffect } from 'react'

/** Permukaan kaca yang bereaksi pada kursor/sentuhan. Cukup menulis variabel CSS; semua gambar dikerjakan liquid.css. */
const SURFACE = '.surface-pill,.surface-card,.surface-modal,.hero-glass'
const TILT_MAX = { x: 5, y: 7 } // derajat, hanya untuk .hero-glass dan hanya mouse

/**
 * Satu listener untuk seluruh aplikasi (event delegation + rAF). Hanya elemen yang sedang disentuh yang diperbarui,
 * dan semuanya dilepas lagi (dengan transisi halus) saat kursor keluar. Tidak aktif pada Classic Mode atau reduced motion.
 */
export function useLiquidPointer() {
  useEffect(() => {
    const root = document.documentElement
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0, last: PointerEvent | null = null, cur: HTMLElement | null = null

    const release = (el: HTMLElement | null) => { ['--mx', '--my', '--lit', '--rx', '--ry'].forEach(k => el?.style.removeProperty(k)) }

    const frame = () => {
      raf = 0
      const e = last; if (!e) return
      if (root.dataset.glass !== 'on' || reduce.matches) { release(cur); cur = null; return }
      const el = (e.target as Element | null)?.closest<HTMLElement>(SURFACE) ?? null
      if (el !== cur) { release(cur); cur = el }
      if (!el) return
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height
      el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`)
      el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`)
      el.style.setProperty('--lit', '1')
      if (e.pointerType === 'mouse' && el.classList.contains('hero-glass')) {
        el.style.setProperty('--ry', `${((px - .5) * 2 * TILT_MAX.y).toFixed(2)}deg`)
        el.style.setProperty('--rx', `${((.5 - py) * 2 * TILT_MAX.x).toFixed(2)}deg`)
      }
    }
    const schedule = (e: PointerEvent) => { last = e; if (!raf) raf = requestAnimationFrame(frame) }
    const leave = () => { last = null; release(cur); cur = null }
    const out = (e: PointerEvent) => { if (!e.relatedTarget) leave() }

    document.addEventListener('pointermove', schedule, { passive: true })
    document.addEventListener('pointerdown', schedule, { passive: true }) // sentuhan: kilau muncul di titik jari
    document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') leave() }, { passive: true })
    document.addEventListener('pointercancel', leave, { passive: true })
    document.addEventListener('pointerout', out, { passive: true })
    window.addEventListener('blur', leave)
    return () => {
      cancelAnimationFrame(raf); leave()
      document.removeEventListener('pointermove', schedule); document.removeEventListener('pointerdown', schedule)
      document.removeEventListener('pointercancel', leave); document.removeEventListener('pointerout', out)
      window.removeEventListener('blur', leave)
    }
  }, [])
}
