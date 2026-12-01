import { useEffect } from 'react'

/**
 * Brings in-app Liquid Glass chrome to life with zero idle CPU cost.
 * Tracks pointer position on any element matching `.lg-live` (floating sidebar,
 * mini player, search pill, segmented controls, circular glass buttons) via a
 * single passive listener + rAF, updating `--gx`, `--gy`, and `--glit` on ONLY
 * the active surface so Fresnel rim highlights & internal specular light glide
 * smoothly across the glass as you interact.
 */
export function useGlassPhysics(enabled = true) {
  useEffect(() => {
    if (!enabled) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (window.matchMedia('(hover: none)').matches) return

    let activeEl: HTMLElement | null = null
    let pendingEvent: PointerEvent | null = null
    let raf = 0

    const clearActive = () => {
      if (activeEl) {
        activeEl.style.setProperty('--glit', '0')
        activeEl = null
      }
    }

    const flush = () => {
      raf = 0
      const e = pendingEvent
      pendingEvent = null
      if (!e) return

      const target = e.target instanceof Element ? (e.target.closest('.lg-live') as HTMLElement | null) : null
      if (target !== activeEl) {
        if (activeEl) activeEl.style.setProperty('--glit', '0')
        activeEl = target
      }
      if (!activeEl) return

      const r = activeEl.getBoundingClientRect()
      if (!r.width || !r.height) return
      const x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))
      const y = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100))
      activeEl.style.setProperty('--gx', `${x.toFixed(1)}%`)
      activeEl.style.setProperty('--gy', `${y.toFixed(1)}%`)
      activeEl.style.setProperty('--glit', '1')
    }

    const onMove = (e: PointerEvent) => {
      pendingEvent = e
      if (!raf) raf = requestAnimationFrame(flush)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerleave', clearActive)
    window.addEventListener('blur', clearActive)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerleave', clearActive)
      window.removeEventListener('blur', clearActive)
      clearActive()
    }
  }, [enabled])
}
