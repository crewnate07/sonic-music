# 🎵 Sonic — Liquid Glass Music Player

Hybrid music player: **iTunes preview** + **YouTube MP3 full tracks** + **integrated downloader**.

Zero copy-paste workflow — search, convert, play, download dalam satu app.

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Setup RapidAPI (untuk YouTube MP3 converter)
1. Daftar di https://rapidapi.com/valsuttlej53/api/youtube-info-download-api
2. Subscribe **FREE tier** (125 conversions/day, gratis)
3. Copy API key
4. Buat file `.env`:
```bash
VITE_RAPIDAPI_KEY=your_rapidapi_key_here
```

### 3. Run Development
```bash
npm run dev
```
Buka http://localhost:5173

### 4. Build Production
```bash
npm run build
```
Output: `dist/` (213KB JS gzipped)

## ✨ Features

### 🎧 Dual Music Sources
- **iTunes Search API** → Instant search, 30s preview, major catalog (Radiohead, Beatles, millions tracks)
- **TheAudioDB** → HD artwork enrichment (1000x1000+ album covers)
- **YouTube MP3 Converter** → Full track via RapidAPI (paste YouTube URL)

### ⬇️ Integrated Downloader
- Convert YouTube → MP3 (192kbps)
- Real-time progress bar (10-60s conversion)
- Direct play di browser (`<audio>` HTML5 player)
- One-click download button
- **Zero workflow friction** — no bolak-balik copy-paste antar tools

### 🎨 Design
- **Liquid Glass theme** — glassmorphism dengan gradient dinamis
- **TextMorph Welcome** — 18 bahasa animasi scramble (Hello, Halo, こんにちは, Bonjour, Hola, Ciao, नमस्ते, 안녕하세요, Olá, Привет, مرحبا, 你好, dll)
- **Full player controls** — play/pause, seek, volume, shuffle, repeat, queue
- **Persistent bottom player** — playback tetap jalan saat navigasi
- **Responsive** — mobile & desktop optimized

### ⚠️ Limitations
- iTunes preview: 30 detik (DRM Apple)
- YouTube MP3: manual URL input (no integrated search)
- RapidAPI free tier: 125 conversions/day

## File Structure

```
src/
├── audio/
│   ├── PlayerContext.tsx      # Audio engine & state
│   └── tone.ts                # Mock tone generator (fallback)
├── components/
│   ├── PlayerBar.tsx          # Bottom player bar
│   ├── TrackRow.tsx           # Track list item + Cover
│   ├── Sidebar.tsx            # Navigation
│   └── ui/text-morph.tsx      # Greeting animation
├── pages/
│   ├── Home.tsx               # Featured tracks
│   ├── Search.tsx             # Search UI
│   └── NowPlaying.tsx         # Full player
├── services/
│   ├── itunesProvider.ts      # iTunes + TheAudioDB hybrid ✅ ACTIVE
│   ├── theaudiodb.ts          # HD artwork enrichment
│   ├── youtubeMp3.ts          # YouTube MP3 conversion logic
│   ├── jamendoProvider.ts     # Jamendo (optional, unused)
│   └── youtubeProvider.ts     # YouTube provider (legacy, unused)
├── theme/ThemeContext.tsx     # Liquid Glass state
├── types.ts                   # Track, MusicProvider interfaces
└── welcome/Welcome.tsx        # Welcome screen
```

## 📖 Usage

### Search & Preview (iTunes)
1. Search lagu di search bar
2. Instant results dari iTunes (millions tracks, major artists)
3. Click track → play 30s preview
4. HD artwork automatic dari TheAudioDB (1000x1000+)

### Full Track via YouTube MP3
1. Cari lagu di YouTube (browser lain atau YouTube app)
2. Copy URL video (e.g., `https://youtube.com/watch?v=dQw4w9WgXcQ`)
3. Scroll ke section **"Full Track via YouTube"** di Home page
4. Paste URL → click **Convert**
5. Wait 10-60 detik (progress bar real-time)
6. **Play** langsung di browser atau **Download MP3** (one click)

## Testing Checklist

- [x] Search mengembalikan hasil real dari iTunes
- [x] Empty state untuk hasil kosong
- [x] Click track memuat metadata + artwork
- [x] Audio benar-benar terdengar setelah Play (30s preview)
- [x] Pause, seek, volume controls berfungsi
- [x] Next/previous track works
- [x] Bottom player sinkron dengan Now Playing
- [x] Navigasi tidak interrupt playback
- [x] Error stream handling (API error, no src)
- [x] Liquid Glass toggle tetap berfungsi
- [x] Responsive di mobile & desktop
- [x] **No setup required** — langsung jalan tanpa API key

## Known Limitations

1. **Preview duration:** 30 detik per track (iTunes license)
2. **No download:** Preview DRM-protected, tidak bisa didownload
3. **Version filter:** iTunes tidak return version metadata, semua track default `original`
4. **Autocomplete:** iTunes API tidak ada suggest endpoint, autocomplete disabled

## ⚠️ Legal & Ethical Use

- **iTunes preview:** Legal, public API, respects Apple ToS
- **YouTube MP3:** **Personal use only**, respect copyright
- **Download feature:** User responsibility untuk own/license content
- **Do NOT** distribute copyrighted material tanpa izin

### RapidAPI Pricing
- **FREE tier:** 500 units/day (~125 MP3 conversions)
- **Pro tier ($5/mo):** 100K units/month (~25K conversions)
- Progress polling FREE (tidak count kuota)

---

## 🎯 Tech Stack

- React + TypeScript + Vite
- Tailwind CSS (liquid glass styling)
- iTunes Search API (public, no auth)
- TheAudioDB API (HD artwork, free tier)
- RapidAPI YouTube Info & Download (MP3 conversion)

---

## 📝 License

Personal project. Music sources subject to their respective terms:
- iTunes Search API: Apple Inc.
- TheAudioDB: Community database
- YouTube content: Copyright holders

**Use responsibly. Respect artists and copyright laws.**

Built with ❤️ untuk personal music discovery & download workflow.
