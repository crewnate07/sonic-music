import type { CSSProperties } from 'react'

interface SonicLogoProps {
  size?: number
  playing?: boolean
  className?: string
  style?: CSSProperties
}

/**
 * Bespoke Sonic emblem: "Optical S-Aperture"
 * Two precision acoustic wave arcs curving around a central crimson focal node,
 * forming a sculpted 'S' & convex glass lens aperture in a continuous squircle frame.
 */
export function SonicLogo({ size = 26, playing = false, className = '', style }: SonicLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`sonic-logo${playing ? ' sonic-logo--playing' : ''}${className ? ` ${className}` : ''}`}
      style={style}
    >
      {/* Subtle squircle lens housing */}
      <rect
        x="1.25"
        y="1.25"
        width="33.5"
        height="33.5"
        rx="10.5"
        stroke="currentColor"
        strokeOpacity="0.16"
        strokeWidth="1.5"
      />
      {/* Upper acoustic wave arc (top half of sculpted S / lens crest) */}
      <path
        d="M25.5 11.4C23.5 9.1 20.6 7.8 17.4 8C13.1 8.2 10 10.9 10 14.2C10 17.6 13.4 18.8 18 19.6"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Lower acoustic wave arc (bottom half of sculpted S / lens trough) */}
      <path
        d="M10.5 24.6C12.5 26.9 15.4 28.2 18.6 28C22.9 27.8 26 25.1 26 21.8C26 18.4 22.6 17.2 18 16.4"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Outer harmonic echo ripples */}
      <path
        d="M27.6 14.8C28.4 16.3 28.7 18.1 28.4 19.9"
        stroke="currentColor"
        strokeOpacity="0.38"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M8.4 21.2C7.6 19.7 7.3 17.9 7.6 16.1"
        stroke="currentColor"
        strokeOpacity="0.38"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Focal acoustic resonance core */}
      <circle className="sonic-logo__core" cx="18" cy="18" r="2.75" fill="#fa233b" />
    </svg>
  )
}
