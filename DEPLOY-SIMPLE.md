# 🚀 DEPLOY TANPA LOGIN - GitHub Pages

## Cara Paling Gampang (5 Menit)

### 1. Upload ke GitHub
1. Buka https://github.com/new
2. Repository name: `sonic-music-downloader`
3. **Public**
4. Jangan centang "Add README"
5. **Create repository**

### 2. Upload Folder `dist`
Di page repository baru:
1. Klik **"uploading an existing file"**
2. Drag **semua isi folder `dist`** (index.html + folder assets)
3. **Commit changes**

### 3. Enable GitHub Pages
1. Repository → **Settings** (tab kanan atas)
2. Sidebar kiri → **Pages**
3. **Source**: Deploy from a branch
4. **Branch**: `main` → folder: `/ (root)`
5. **Save**

### 4. Tunggu Deploy (1-2 menit)
URL: `https://crewnate07.github.io/sonic-music-downloader`

---

## ⚠️ PROBLEM: GitHub Pages Gak Bisa Env Variable

API key harus di-hardcode di build (kurang aman kalau public repo).

---

## SOLUSI TERBAIK: Render.com (Gratis + Env Variable)

1. Daftar: https://render.com
2. "New" → "Static Site"
3. Connect GitHub atau **"Public Git repository"**
4. Build command: `npm run build`
5. Publish directory: `dist`
6. **Environment variables** (Advanced):
   - Key: `VITE_RAPIDAPI_KEY`
   - Value: `db153b9d2fmsh3997bbf486a5781p1ae0f5jsnd6a11f0e0864`
7. **Create Static Site**

Deploy otomatis, dapat URL 24/7, env variable aman.

---

Mau coba **Render** (recommended) atau **GitHub Pages** (simple tapi API key exposed)?
