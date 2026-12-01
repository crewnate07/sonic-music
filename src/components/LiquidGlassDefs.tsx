import { useEffect, useState } from 'react'

interface Maps {
  pill: string
  circle: string
  loupe: string
  card: string
}

/**
 * Generates a physically-based convex meniscus displacement map for SVG <feDisplacementMap>.
 * R channel = horizontal refraction offset (128 neutral), G channel = vertical offset (128 neutral).
 * Uses an exact rounded-rectangle SDF with a smooth Snell-style bevel profile so edges bend light
 * while the interior remains optically crisp — matching Apple's Liquid Glass material behavior.
 */
function buildDisplacementMap(
  width: number,
  height: number,
  radius: number,
  bevel: number,
  centerBulge = 0.08,
): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const img = ctx.createImageData(width, height)
  const data = img.data
  const halfW = width / 2
  const halfH = height / 2
  const r = Math.min(radius, halfW, halfH)
  const bx = halfW - r
  const by = halfH - r

  const sdf = (px: number, py: number): number => {
    const ax = Math.abs(px) - bx
    const ay = Math.abs(py) - by
    const ox = Math.max(ax, 0)
    const oy = Math.max(ay, 0)
    return Math.hypot(ox, oy) + Math.min(Math.max(ax, ay), 0) - r
  }

  for (let y = 0; y < height; y++) {
    const py = y + 0.5 - halfH
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - halfW
      const d = sdf(px, py)
      const idx = (y * width + x) * 4

      if (d >= 0) {
        data[idx] = 128
        data[idx + 1] = 128
        data[idx + 2] = 128
        data[idx + 3] = 255
        continue
      }

      const distIn = -d
      let dx = 0
      let dy = 0

      // 1. Curved convex rim bevel (strong refraction along perimeter)
      if (distIn < bevel) {
        // Numerical SDF gradient pointing outward from shape
        const eps = 1.0
        const gx = sdf(px + eps, py) - sdf(px - eps, py)
        const gy = sdf(px, py + eps) - sdf(px, py - eps)
        const len = Math.hypot(gx, gy) || 1
        const nx = gx / len
        const ny = gy / len

        // u = 0 at outer rim, 1 at end of bevel
        const u = distIn / bevel
        // Smooth convex profile: steepest near edge, smoothly flattens to 0 at bevel interior
        const curve = Math.pow(1 - u, 1.85)
        // Tiny anti-alias feather on the outermost 1.5px to prevent jagged artifacts
        const edgeFade = Math.min(1, distIn / 1.8)
        const mag = curve * edgeFade

        // Pull pixels inward toward center along rim (convex lens magnification/refraction)
        dx -= nx * mag
        dy -= ny * mag
      }

      // 2. Subtle optical dome bulge across the center for spherical loupe / circular lenses
      if (centerBulge > 0) {
        const ux = px / halfW
        const uy = py / halfH
        dx -= ux * centerBulge
        dy -= uy * centerBulge
      }

      data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)))
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)))
      data[idx + 2] = 128
      data[idx + 3] = 255
    }
  }

  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL('image/png')
}

/**
 * Hidden global SVG filter registry providing real optical Liquid Glass refraction
 * for pills, circular buttons, interactive loupes, and floating sheets.
 * Chromium/Brave renders full backdrop displacement + subtle chromatic aberration;
 * other engines gracefully fall back via CSS.
 */
export function LiquidGlassDefs() {
  const [maps, setMaps] = useState<Maps | null>(null)

  useEffect(() => {
    // Skip heavy offscreen displacement map generation on coarse/mobile GPUs (e.g. Helio G99)
    // where pure hardware-accelerated CSS frosted glass runs at locked 60fps.
    if (window.matchMedia('(max-width: 767px), (pointer: coarse)').matches) return
    setMaps({
      pill: buildDisplacementMap(256, 72, 36, 18, 0.03),
      circle: buildDisplacementMap(128, 128, 64, 28, 0.14),
      loupe: buildDisplacementMap(220, 220, 110, 56, 0.22),
      card: buildDisplacementMap(256, 160, 32, 24, 0.02),
    })
  }, [])

  if (!maps) return null

  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: 'fixed', width: 0, height: 0, pointerEvents: 'none', overflow: 'hidden' }}
    >
      <defs>
        {/* Floating Pill Chrome (Nav Capsule & Mini Player) */}
        <filter id="lg-pill" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={maps.pill} result="dispMap" preserveAspectRatio="none" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="dispMap"
            scale="22"
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
          <feGaussianBlur in="refracted" stdDeviation="0.6" />
        </filter>

        {/* Circular Glass Button & Thumb */}
        <filter id="lg-circle" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={maps.circle} result="dispMap" preserveAspectRatio="none" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="dispMap"
            scale="26"
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
        </filter>

        {/* Interactive Hero Optical Loupe with subtle prismatic RGB chromatic dispersion */}
        <filter id="lg-loupe" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={maps.loupe} result="dispMap" preserveAspectRatio="none" />

          {/* Red channel slightly wider refraction */}
          <feDisplacementMap in="SourceGraphic" in2="dispMap" scale="44" xChannelSelector="R" yChannelSelector="G" result="dispR" />
          <feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="rOnly" />

          {/* Green channel baseline refraction */}
          <feDisplacementMap in="SourceGraphic" in2="dispMap" scale="38" xChannelSelector="R" yChannelSelector="G" result="dispG" />
          <feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="gOnly" />

          {/* Blue channel slightly tighter refraction */}
          <feDisplacementMap in="SourceGraphic" in2="dispMap" scale="32" xChannelSelector="R" yChannelSelector="G" result="dispB" />
          <feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="bOnly" />

          <feBlend in="rOnly" in2="gOnly" mode="screen" result="rg" />
          <feBlend in="rg" in2="bOnly" mode="screen" result="rgb" />
        </filter>

        {/* Floating Sheet / Popover Glass */}
        <filter id="lg-card" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={maps.card} result="dispMap" preserveAspectRatio="none" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="dispMap"
            scale="18"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  )
}
