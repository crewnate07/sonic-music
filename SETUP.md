# 🚀 SETUP LENGKAP - Sonic Music Downloader

## 1. Install Dependencies
```bash
npm install
```

## 2. Setup RapidAPI (2 API gratis)

Sonic butuh **2 API berbeda** dari RapidAPI:

### API #1: YouTube Search (untuk cari lagu)
1. Buka https://rapidapi.com/h0p3rwe/api/youtube-search-and-download
2. Klik **"Subscribe to Test"**
3. Pilih **BASIC plan** ($0/bulan - GRATIS)
4. Subscribe

### API #2: YouTube to MP3 (untuk convert)
1. Buka https://rapidapi.com/valsuttlej53/api/youtube-info-download-api
2. Klik **"Subscribe to Test"**
3. Pilih **BASIC plan** ($0/bulan - GRATIS, 125 conversions/day)
4. Subscribe

### Ambil API Key (sama untuk kedua API)
1. Setelah subscribe, buka **Code Snippets** tab di salah satu API
2. Copy value dari header `x-rapidapi-key`
3. Buat file `.env` di root project:
```bash
VITE_RAPIDAPI_KEY=paste_api_key_kamu_disini
```

## 3. Run Development
```bash
npm run dev
```
Buka http://localhost:5173

## 4. Test Fitur Download
1. Klik tab **"Downloads"** di sidebar
2. Search: "Creep Radiohead original"
3. Checklist lagu yang mau didownload
4. Klik **"Download Selected"**
5. Wait conversion → auto download MP3

---

## 📖 Usage

### Home (iTunes Preview)
- Search lagu → instant results dari iTunes
- Play 30s preview
- HD artwork dari TheAudioDB

### Downloads (YouTube Full Track)
- Search langsung di YouTube
- Batch select → download multiple tracks
- MP3 192kbps auto-downloaded

---

## ⚠️ Notes

- **2 API keys perlu subscribe terpisah** (tapi pakai API key yang sama)
- Free tier: 125 conversions/day (cukup untuk personal use)
- Personal use only, respect copyright
- Build size: 222KB JS gzipped

---

## 🔧 Troubleshooting

**Error: HTTP 403 atau "check API key"**
→ Pastikan sudah subscribe ke **kedua API** di atas (youtube-search-and-download + youtube-info-download-api)

**Search tidak muncul hasil**
→ Check console browser (F12) untuk debug response. Subscribe youtube-search-and-download API.

**Convert gagal**
→ Check API key di `.env`. Subscribe youtube-info-download-api.

---

Built with ❤️ untuk personal music workflow.
