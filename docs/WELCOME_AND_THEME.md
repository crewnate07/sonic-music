# Welcome Page & Liquid Glass

## Perilaku Welcome saat reload
Diatur di satu tempat: `src/config.ts` → `WELCOME_MODE`.

| Mode | Perilaku |
|---|---|
| `'session'` (default) | Tampil sekali per tab/sesi. Reload di tab yang sama **tidak** menampilkan lagi. |
| `'once'` | Hanya kunjungan pertama di perangkat (localStorage). |
| `'always'` | Setiap load, termasuk reload. |
| `'never'` | Tidak pernah (kecuali `?welcome` atau tombol di Settings). |

Berpindah halaman di dalam aplikasi tidak pernah memunculkan Welcome (statusnya ada di `App`, di atas `view`).
Untuk testing: buka `/?welcome`, atau Settings → "Putar ulang". Untuk reset manual: hapus `sonic:welcome-seen` dari storage.

## Tema
- Atribut `html[data-glass="on|off"]` menentukan skin; kunci localStorage: `sonic:glass` (`on`/`off`, default `on`).
- Skrip inline di `index.html` menerapkan atribut sebelum React render (tanpa kedipan).
- Semua skin ada di `src/styles/glass.css` lewat class semantik (`surface-bar`, `surface-pill`, `surface-card`, `surface-modal`, `surface-input`, `ctl`, `chip`, `nav-shell`, `nav-item`, `scrim`).
  Komponen baru cukup memakai class tersebut agar otomatis mengikuti kedua mode.
- Geometri sama di kedua mode; garis tepi/highlight memakai `box-shadow inset`.
- `prefers-reduced-transparency` dan browser tanpa `backdrop-filter` otomatis memakai permukaan hampir solid.

## Liquid Glass: di mana toggle-nya
- **Settings** sekarang item navigasi tersendiri (bar bawah di HP, bawah sidebar di desktop) dan tombol berlabel "Pengaturan" di header.
- Kartu **Liquid Glass** ada di paling atas modal Settings: saklar besar berlabel ON/OFF + teks "Mode saat ini".
- Layar sambutan juga punya saklar "Liquid Glass ON/OFF" di pil atas, jadi pilihan bisa diatur sebelum masuk.
- Semuanya memakai satu state (`ThemeContext`) dan satu kunci `sonic:glass`, jadi selalu sinkron.

## Perbedaan visual ON vs OFF
| | ON (Liquid Glass) | OFF (Classic) |
|---|---|---|
| Navigasi & player | pil kaca melayang, blur + saturate, tepi putih tipis, highlight, rim light | bar solid menempel |
| Header, modal, kartu | translusen + blur | solid |
| Welcome | latar chrome/liquid, pil & tombol kaca | latar solid gelap, tanpa blob/blur |
| Cahaya latar | mengikuti rona sampul lagu (`--hue`) | tidak ada |

## Cover art demo
`coverArt()` di `src/lib.ts` membuat sampul SVG (data URI) dari rona + judul lagu. Tanpa aset eksternal; mock data tidak berubah.
