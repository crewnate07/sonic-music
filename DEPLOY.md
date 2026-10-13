# 🚀 DEPLOY SONIC - 24/7 Online dengan Password

## Pilihan Deploy (Gratis 24/7)

### **Opsi 1: Vercel (RECOMMENDED - Paling Gampang)**

#### 1. Install Vercel CLI
```bash
npm i -g vercel
```

#### 2. Deploy
```bash
cd C:/Users/crewn/Downloads/sonic-morph
vercel
```

Follow prompts:
- Login dengan GitHub/email
- Project name: `sonic-morph`
- Override settings? **No**
- Deploy? **Yes**

#### 3. Set Environment Variable (API Key)
```bash
vercel env add VITE_RAPIDAPI_KEY
```
Paste: `db153b9d2fmsh3997bbf486a5781p1ae0f5jsnd6a11f0e0864`
Select: **Production**

#### 4. Redeploy dengan Env
```bash
vercel --prod
```

#### 5. URL Online
Vercel kasih URL: `https://sonic-morph-xxx.vercel.app`

**Share URL + password ke orang tertentu.**

---

### **Password Default:**
```
sonic2026
```

**Ganti password:** Edit `src/components/PasswordGate.tsx` line 3:
```typescript
const CORRECT_PASSWORD = 'passwordbaru123'
```
Terus deploy ulang.

---

## Opsi 2: Netlify (Alternatif Vercel)

#### 1. Install Netlify CLI
```bash
npm i -g netlify-cli
```

#### 2. Deploy
```bash
cd C:/Users/crewn/Downloads/sonic-morph
netlify deploy --prod
```

Follow prompts:
- Login
- Create new site
- Build command: `npm run build`
- Publish directory: `dist`

#### 3. Set Env Variable
Dashboard Netlify → Site Settings → Environment Variables:
- Key: `VITE_RAPIDAPI_KEY`
- Value: `db153b9d2fmsh3997bbf486a5781p1ae0f5jsnd6a11f0e0864`

#### 4. Redeploy
```bash
netlify deploy --prod
```

URL: `https://your-site.netlify.app`

---

## Opsi 3: Railway (Alternatif lain)

1. Daftar https://railway.app
2. "New Project" → "Deploy from GitHub"
3. Connect repo atau upload folder
4. Add env: `VITE_RAPIDAPI_KEY=db153b9d2fmsh3997bbf486a5781p1ae0f5jsnd6a11f0e0864`
5. Deploy

---

## 🔒 Password Protection

Sonic sekarang punya **password gate**:
- User buka URL → diminta password
- Password benar → akses penuh
- Password salah → tetap di login screen

**Password tersimpan di session** (hilang kalau close browser).

---

## 📱 Akses dari HP

Setelah deploy, buka URL di HP:
1. `https://sonic-morph-xxx.vercel.app`
2. Masukkan password: `sonic2026`
3. Done! Bisa search + download dari HP

---

## ⚙️ Update Password

Edit `src/components/PasswordGate.tsx`:
```typescript
const CORRECT_PASSWORD = 'passwordbaruuuu'
```

Deploy ulang:
```bash
vercel --prod
```

---

## 🎯 Recommended: Vercel

**Kenapa Vercel?**
- ✅ Deploy paling cepat (1 command)
- ✅ Auto SSL (HTTPS)
- ✅ Global CDN (cepat dari mana aja)
- ✅ Free tier generous (100GB bandwidth/bulan)
- ✅ Auto rebuild kalau update code

**Coba deploy sekarang:**
```bash
npm i -g vercel
vercel
```

Kasih tau kalau butuh bantuan deploy! 🚀
