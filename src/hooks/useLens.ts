import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

type Box = { x: number; y: number; w: number; h: number }
type MotionAxis = 'x' | 'y' | null

/**
 * Measures the element marked `data-current="true"` inside the returned container ref
 * and exposes CSS variables + motion axis (`moving`) so the liquid lens stretches
 * organically along its direction of travel before settling into place.
 */
export function useLens<T extends HTMLElement = HTMLDivElement>(key: unknown) {
  const ref = useRef<T>(null)
  const prevBox = useRef<Box | null>(null)
  const timer = useRef<number>()
  const [box, setBox] = useState<Box | null>(null)
  const [moving, setMoving] = useState<MotionAxis>(null)

  const measure = useCallback((animate = false) => {
    const el = ref.current?.querySelector<HTMLElement>('[data-current="true"]')
    if (!el || !el.offsetWidth) {
      setBox(null)
      prevBox.current = null
      return
    }
    const next: Box = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }
    const old = prevBox.current
    if (old && old.x === next.x && old.y === next.y && old.w === next.w && old.h === next.h) return

    if (animate && old) {
      const dx = Math.abs(next.x - old.x)
      const dy = Math.abs(next.y - old.y)
      const axis: MotionAxis = dx >= dy ? 'x' : 'y'
      setMoving(axis)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setMoving(null), 520)
    }

    prevBox.current = next
    setBox(next)
  }, [])

  useLayoutEffect(() => {
    measure(true)
  }, [key, measure])

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const ro = new ResizeObserver(() => measure(false))
    ro.observe(root)
    return () => {
      ro.disconnect()
      window.clearTimeout(timer.current)
    }
  }, [measure])

  const style = box
    ? ({ '--x': `${box.x}px`, '--y': `${box.y}px`, '--w': `${box.w}px`, '--h': `${box.h}px` } as CSSProperties)
    : undefined

  return { ref, style, moving }
}
