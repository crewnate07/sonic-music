# Sonic — True Liquid Glass Design System

This document is the visual and architectural constitution for **Sonic**. Follow it strictly whenever adding screens, controls, or animations so the product never drifts back toward generic "AI slop" dark-mode templates.

---

## 1. Core Principle: Strict Two-Layer Hierarchy

Modeled on Apple's **Liquid Glass** (iOS 26 / macOS Tahoe / Apple Music):

1. **Layer 01 — Content Layer (Zero Glass):**
   - Album artwork, featured release blocks, liner-note tracklists, editorial typography, and forms stay **solid, opaque, and razor-sharp** on `--bg` / `--surface`.
   - Never apply `backdrop-filter` to content cards, list rows, or hero containers.
2. **Layer 02 — Floating Chrome Layer (True Liquid Glass):**
   - **Only** floating navigation and transport chrome uses Liquid Glass: floating desktop sidebar (`.sb`), mobile tab pill & search circle (`.tabbar`, `.tabbar__search`), floating mini player (`.mp`), floating search pill (`.search-pill`), segmented controls (`.seg`), overlays/sheets (`.settings-sheet`, `.picker`), and floating circular media actions (`.lg-circle`).
   - Content flows edge-to-edge beneath this chrome so its colors bend organically through the curved glass rims on scroll.

---

## 2. Color & Surface Tokens (`src/styles/tokens.css`)

Sonic supports **Daylight (`data-surface="light"`)**, **Dark OLED (`data-surface="dark"`)**, and **OS Auto** (`ThemeContext`), plus **Glass On / Classic Off (`data-glass="on|off"`)**.

| Token | Daylight (`light`) | Dark OLED (`dark`) | Usage |
| :--- | :--- | :--- | :--- |
| `--bg` | `#f5f5f7` | `#050507` | Primary canvas |
| `--surface` | `#ffffff` | `#0e0e11` | Content cards & Classic fallback |
| `--surface-2` | `#ececf0` | `#17171c` | Subtle fills & skeletons |
| `--ink` | `#111113` | `#f5f5f7` | Primary text & primary solid CTA |
| `--ink-2` | `#52525b` | `#a1a1aa` | Secondary labels & artist names |
| `--ink-3` | `#86868b` | `#6e6e73` | Mono captions, track numbers, durations |
| `--accent` | `#fa233b` | `#fa233b` | Single restrained accent (live EQ, liked heart, active dot, progress) |
| `--hue` | Dynamic (from track) | Dynamic (from track) | Subtle ambient caustic light & active mini-player rim catch |

### Banned Patterns (Anti-AI-Slop Guardrails)
- **Never** use purple-to-cyan or purple-to-pink gradients (`#7c5cff`, `#22e1ff`, `from-purple-500 to-pink-500`).
- **Never** place `<Sparkles />` icons on UI toggles or badges.
- **Never** stack glass cards on top of glass backgrounds.
- **Never** use heavy muddy frosted blur (`blur(24px+)`) without optical meniscus refraction on Chromium.

---

## 3. Optical Refraction & Living Glass Physics

- **Global SVG Refraction Registry ([LiquidGlassDefs.tsx](src/components/LiquidGlassDefs.tsx)):**
  - Generates physically-based convex rounded-box SDF meniscus displacement maps on an offscreen `<canvas>` once at mount:
    - `#lg-pill` — floating pills & capsules (`scale="22"`, low `blur(2.2px)`).
    - `#lg-circle` — circular glass controls (`scale="26"`).
    - `#lg-card` — floating sidebar & modal sheets (`scale="18"`).
    - `#lg-loupe` — landing page interactive optical loupe with RGB chromatic dispersion (`scale 44 / 38 / 32`).
  - Non-Chromium engines degrade cleanly via `@supports not (backdrop-filter: url(#lg-pill))`.
- **Living Pointer Physics ([useGlassPhysics.ts](src/hooks/useGlassPhysics.ts)):**
  - Any chrome surface marked `.lg-live` smoothly tracks pointer position (`--gx`, `--gy`, `--glit`) via registered CSS `@property` transitions, driving a 1.5px Fresnel prismatic rim ring and internal specular pool with zero idle CPU cost.
- **Elastic Sliding Lens ([useLens.ts](src/hooks/useLens.ts)):**
  - `.nav-lens` stretches organically along its axis of travel (`data-moving="x|y"`) with damped spring physics (`--spring-elastic`) when switching tabs or segmented options.

---

## 4. Brand Mark & Typography

- **Logo — Optical S-Aperture ([SonicLogo.tsx](src/components/SonicLogo.tsx)):**
  - Two precision acoustic wave arcs forming a sculpted **S** inside a continuous squircle lens housing, centered on a crimson `#fa233b` focal node that gently pulses while music is playing.
- **Type Scale:**
  - **Display & UI:** `Plus Jakarta Sans` (`-0.048em` tracking on page titles, `line-height: 0.96`).
  - **Editorial Italic Accent:** `Instrument Serif` (used sparingly on 1 word in headlines).
  - **Technical Telemetry:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` for track indices (`01`), durations (`03:42`), counts, and keyboard shortcuts.

---

## 5. Accessibility & Motion Discipline

- All animations, elastic lens morphing, ambient caustics, and logo pulses halt cleanly under `prefers-reduced-motion: reduce`.
- All Liquid Glass surfaces fall back to solid `--surface` under `prefers-reduced-transparency: reduce`.
- Every interactive control exposes clear focus rings (`2px solid var(--accent)`) and full keyboard support (`Space`, `←/→`, `/`, `L`, `Shift+N`, `Escape`).
