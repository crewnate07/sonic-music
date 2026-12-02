# Sonic Music

**Sound, bent through light.**

A minimalist, 60fps True Liquid Glass web music player built with React, TypeScript, and Vercel Serverless Functions — combining **Official YouTube Full-Track Streaming**, **Spotify-style Community Playlist Co-Occurrence**, an **Invisible Multi-AI Curator (`Sonic Vibe`)**, **Sonic Taste Memory**, and **Security-First Google OAuth YouTube Music Sync**.

**Live Production:** https://sonic-music-one.vercel.app

---

## Core Architecture & Features

### 1. Strict Two-Layer True Liquid Glass UI
- **Layer 01 (Content — Zero Glass):** Album covers, Home cards, and scrolling `TrackRow` / `QueueDrawer` items remain solid and opaque (`#050507` / `#0e0e11` OLED Dark or `#f5f5f7` / `#ffffff` Daylight) with `content-visibility: auto` and zero `backdrop-filter` on scrollable lists.
- **Layer 02 (Floating Chrome — True Liquid Glass):** Only floating navigation and transport controls (`Sidebar`, mobile tab bar, `PlayerBar`, `QueueDrawer`, modals) use optical glass refraction with pointer-reactive Fresnel rims on desktop and GPU-friendly frosted compositing on mobile (tuned for mid-range GPUs like Helio G99 / Mali-G57).
- **Isolated `TimeContext` (~250ms rAF throttle):** Playback time updates are completely decoupled from `PlayerContext`, ensuring `Home`, `Search`, `Sidebar`, and `TrackRow` lists never re-render while audio plays.
- **Mobile-First Ergonomics:** `100dvh` + `env(safe-area-inset-bottom)`, compact mobile `TrackRow` with thumb-friendly **`⋮` Action Bottom-Sheet** via portal, and bottom-sheet `QueueDrawer` with Up/Down reorder controls.

### 2. Full-Track Audio Engine & Synced Lyrics
- **Official YouTube Data API v3 + YouTube IFrame Player:** Full-track playback with 1-track-ahead lazy `youtubeId` resolution and `localStorage` match caching to conserve daily API quota.
- **Duration & Livestream Guard:** Batch-verifies real video durations (`videos.list`) to reject livestreams, 1-hour mixes, and 60-hour ambient loops, automatically selecting the closest duration match.
- **Time-Synced Lyrics:** Live synced & plain lyrics via LRCLIB with click-to-seek and auto-scroll.
- **Media Session API & Local Audio:** Lock-screen artwork and hardware/headset transport controls, plus local audio file playback.

### 3. Spotify + YouTube Music-Style Queue & Discovery Engine (`/api/yt-bridge`)
- **Dual-Lane Queue (`queueEngine.ts`):**
  - `priorityQueue`: **Play Next** inserts at index `0`; **Add to Queue** appends to the end of the manual lane.
  - `upNextQueue`: Context & endless Autoplay radio lane with non-destructive Shuffle (`originalUpNext`), `localStorage` persistence, and auto-skip resilience on stream errors.
- **Community Playlist Co-Occurrence:**
  - **Deezer Community Playlists (`Community Mix`):** Scans small-to-medium human-curated playlists (6–280 tracks, filtering generic Top 50 spam), weights verified anchor playlists 3×, and ranks tracks by cross-playlist co-occurrence.
  - **YouTube Public Community Playlists (`Community YT`):** Activates for underground, slowed+reverb, dreamcore, and liminal tracks — returning real human-curated tracks with verified durations (`25s–12m`) and `youtubeId` already attached (zero extra search quota on playback).
- **MusicBrainz + ListenBrainz + Deezer Radio:** Strictly capped at 1 MusicBrainz seed lookup (`2.2s` timeout + proper `User-Agent`) with automatic fast fallback to Deezer Collaborative Radio.
- **Invisible Multi-AI Curator (`Sonic Vibe`):**
  - Smart-triggered only when needed (**Vibe Rescue** at `>= 2` fast skips, **Niche/Edited tracks**, or **Fallback `< 4` tracks**).
  - 4-provider resilient fallback/round-robin chain (**Groq** → **OpenRouter** → **NVIDIA NIM** → **Google Gemini**) within a strict **4.5s total time budget**, artist+title catalog verification (zero hallucinated tracks), and strict energy/genre locking to `nowPlaying`.

### 4. Sonic Taste Memory (`tasteMemory.ts`)
100% local, zero-latency personalization engine in `localStorage`:
- **Implicit Signal Scoring:** Heard `>= 20s` (`+1`, repeat bonus `+3`), completed `>= 80%` (`+3`), Liked (`+5`), fast manual skip `< 15s` (`-3`).
- **24-Hour Artist Skip Cooldown:** Two consecutive fast skips for the same artist place that artist on a 24h cooldown across both client and `/api/yt-bridge`.
- **21-Day Time Decay:** Recent taste naturally outweighs tracks from months ago.
- **Time-of-Day Context:** Adapts `Home` and queue ranking across *Morning*, *Afternoon*, *Evening*, and *Late Night* listening habits.
- **75/25 `On Repeat` Injection:** Weaves up to 3 repeated/liked tracks into slots 3, 7, and 11 **strictly within the active track's sonic ecosystem** (automatically disabled in `Discover` mode).

### 5. Security-First Google OAuth & YouTube Music Sync (`/api/auth`, `/api/yt-sync`)
- **OAuth 2.0 Authorization Code Flow + PKCE (`S256`) + 256-bit CSRF `state`** verified with `crypto.timingSafeEqual`.
- **Zero Tokens in Frontend JS / `localStorage`:** Google `access_token` and `refresh_token` are encrypted server-side with **AES-256-GCM** (`SESSION_SECRET`) inside an **`HttpOnly; Secure; SameSite=Lax`** cookie (`sonic_session`), with silent server-side token refresh.
- **Least-Privilege Scope:** Requests only `openid email profile` + `youtube.readonly` to sync YouTube Liked Music and Playlists into Sonic's `Playlists`, `Home`, and queue taste profile.
- **Hardened Headers & Guards:** Strict host allowlist (anti-open-redirect), same-origin `POST` CSRF validation on logout, strict `playlistId` regex validation, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store` on all auth & personalized responses.

### 6. Installable PWA & Automatic Deploy Refresh
- Network-only Service Worker (`public/sw.js`) + build-time `/version.json` stamp (`vite.config.ts`) + `no-store` headers (`vercel.json`) ensure every production deploy automatically purges stale caches and refreshes open clients cleanly.

---

## Project Structure

```text
api/
├── _authCrypto.ts             # AES-256-GCM cookie encryption, PKCE/CSRF helpers, token refresh
├── auth.ts                    # Google OAuth 2.0 login / callback / me / logout
├── yt-sync.ts                 # Authenticated YouTube Liked Music & Playlist sync proxy
└── yt-bridge.ts               # Community Playlist Co-Occurrence, ListenBrainz/Deezer & 4-provider AI curator

src/
├── audio/
│   ├── TimeContext.tsx        # Isolated ~250ms throttled playback clock store
│   ├── queueEngine.ts         # Dual priorityQueue + upNextQueue state machine & persistence
│   └── PlayerContext.tsx      # Dual YouTube IFrame + HTML5 audio engine, lazy prefetch, Media Session
├── components/
│   ├── PlayerBar.tsx          # Floating Liquid Glass mini-player + isolated Seek & Hairline
│   ├── QueueDrawer.tsx        # Thumb-friendly queue sheet with reorder & source badges
│   ├── TrackRow.tsx           # Desktop inline actions + mobile portal Action Bottom-Sheet
│   ├── Sidebar.tsx            # Desktop glass sidebar + mobile scroll-reactive tab bar
│   ├── SettingsModal.tsx      # Surface theme, Liquid Glass toggle, Google Sync & engine status
│   └── SonicLogo.tsx          # Bespoke SVG S-Aperture optical brand mark
├── pages/
│   ├── Home.tsx               # Time-of-day & YouTube-taste personalized feed
│   ├── Search.tsx             # YouTube Music full-track search + Deezer catalog fallback
│   ├── NowPlaying.tsx         # Immersive player, vibe chips, HD cover enrichment & synced lyrics
│   ├── Playlists.tsx          # Local collections + synced YouTube Music playlists & Liked Music
│   ├── Library.tsx            # Liked tracks & recent plays
│   └── Download.tsx           # Local audio files & direct YouTube link player
├── services/
│   ├── youtubeEngine.ts       # YouTube Data API v3 search, duration-verified resolver & IFrame loader
│   ├── catalogProvider.ts     # Zero-iTunes catalog adapter via /api/yt-bridge
│   ├── queueBridge.ts         # /api/yt-bridge client with 12h cache & skip-signal bypass
│   ├── radioService.ts        # Bridge orchestrator, Taste Memory rerank & 75/25 On-Repeat weaving
│   ├── tasteMemory.ts         # Implicit signal scoring, 24h cooldown, decay & Time-of-Day memory
│   ├── tasteEngine.ts         # Artist/genre clustering & multi-artist Home feed builder
│   ├── lyricsService.ts       # LRCLIB time-synced lyrics fetcher
│   └── theaudiodb.ts          # Lazy HD cover enrichment exclusively in NowPlaying
└── state/
    ├── AuthContext.tsx        # Session state & synced YouTube Music metadata (zero tokens stored)
    └── LibraryContext.tsx     # Local likes, playlists & recent plays
```

---

## Local Development

```bash
npm install
npm run dev       # Frontend only (http://localhost:5173)
npx vercel dev    # Full stack with /api/* serverless functions (http://localhost:3000)
```

Build for production:
```bash
npm run build
```

---

## Environment Variables (Vercel / `.env.local`)

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `VITE_YOUTUBE_API_KEY` | Client + Server | YouTube Data API v3 search, full-track resolver & `Community YT` playlists |
| `GOOGLE_CLIENT_ID` | Server only | Google OAuth 2.0 Web Client ID (`youtube.readonly`) |
| `GOOGLE_CLIENT_SECRET` | Server only | Google OAuth 2.0 Client Secret (never exposed to browser) |
| `SESSION_SECRET` | Server only | 256-bit random key for AES-256-GCM encrypted `HttpOnly` session cookies |
| `APP_URL` | Server only | Canonical origin (`https://sonic-music-one.vercel.app`) for strict OAuth callbacks |
| `GROQ_API_KEY` | Server only | Tier 1 AI curator (`GROQ_MODEL`, default `openai/gpt-oss-20b`) |
| `OPENROUTER_API_KEY` | Server only | Tier 2 AI curator (`OPENROUTER_MODEL`, default `openrouter/free`) |
| `NVIDIA_API_KEY` | Server only | Tier 3 AI curator (`NVIDIA_MODEL`, default `nvidia/nemotron-3.5-bolt-e4b`) |
| `GEMINI_API_KEY` | Server only | Tier 4 AI curator (`GEMINI_MODEL`, default `gemini-2.5-flash`) |
| `AI_STRATEGY` | Server only | Optional routing mode: `fallback` *(default)* or `round-robin` |
| `UPSTASH_REDIS_REST_URL` | Server only | Optional Upstash Redis / Vercel KV URL for encrypted cross-device queue & Taste Memory sync |
| `UPSTASH_REDIS_REST_TOKEN` | Server only | Optional Upstash Redis / Vercel KV REST token (also supports `KV_REST_API_URL` / `KV_REST_API_TOKEN`) |

> **Google OAuth Redirect URI:** `https://sonic-music-one.vercel.app/api/auth?action=callback`

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 5, Tailwind CSS, Lucide Icons
- **Backend:** Vercel Serverless Functions (Node.js ESM + native `node:crypto`)
- **Music & Lyrics APIs:** YouTube Data API v3, YouTube IFrame API, Deezer Public API, MusicBrainz, ListenBrainz, TheAudioDB, LRCLIB
- **AI Curators:** Groq, OpenRouter, NVIDIA NIM, Google Gemini

---

## License

Personal project. Third-party audio streams, artwork, and metadata remain the property of their respective copyright holders and API providers.
