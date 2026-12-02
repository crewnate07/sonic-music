export const fmt = (s: number) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00')
export const grad = (h: number) => `linear-gradient(135deg,hsl(${h} 85% 58%),hsl(${(h + 70) % 360} 80% 30%))`
/** Artwork URL for a track (HD / 600px), falling back to the generated SVG cover. */
export const artOf = (t: { artwork?: string; thumb?: string; hue: number; title: string }) =>
  t.artwork || t.thumb || coverArt(t.hue, t.title)

/** Lightweight thumbnail URL for scrolling TrackRow lists (saves mobile RAM & bandwidth). */
export const thumbOf = (t: { thumb?: string; artwork?: string; hue: number; title: string }) =>
  t.thumb || t.artwork || coverArt(t.hue, t.title)

/* ---------- Cover art demo ----------
   Dibuat di kode sebagai SVG (data URI): tanpa aset eksternal, tanpa hak cipta, dan motifnya
   mengikuti judul lagu (Neon Tides -> ombak, Glass Horizon -> cakrawala, dst). Mock data tidak diubah. */
type Motif = 'waves' | 'horizon' | 'rings' | 'prism' | 'orbs'
const motifOf = (s: string): Motif =>
  /tide|wave|ocean/i.test(s) ? 'waves' : /horizon|afterglow|drive|sun/i.test(s) ? 'horizon'
  : /satellite|orbit|moon/i.test(s) ? 'rings' : /static|midnight|glass/i.test(s) ? 'prism' : 'orbs'

const artCache = new Map<string, string>()
export function coverArt(hue: number, title = ''): string {
  const m = motifOf(title), key = `${hue}|${m}`
  const hit = artCache.get(key); if (hit) return hit
  const h = (o: number, s: number, l: number) => `hsl(${(hue + o) % 360},${s}%,${l}%)`
  const hi = h(150, 95, 72), warm = h(300, 90, 62), dark = h(10, 60, 10)
  const body: Record<Motif, string> = {
    waves: [0, 1, 2, 3, 4].map(i =>
      `<path d="M-10 ${95 + i * 16} C 30 ${70 + i * 16},60 ${120 + i * 16},100 ${95 + i * 16} S 170 ${70 + i * 16},210 ${95 + i * 16}" fill="none" stroke-linecap="round" stroke="${i % 2 ? hi : '#fff'}" stroke-opacity="${(0.6 - i * 0.09).toFixed(2)}" stroke-width="${(3.6 - i * 0.5).toFixed(1)}"/>`).join('')
      + `<circle cx="150" cy="50" r="20" fill="url(#s)" opacity=".92"/>`,
    horizon: `<circle cx="100" cy="98" r="44" fill="url(#s)"/><rect x="0" y="108" width="200" height="92" fill="${dark}" opacity=".8"/>`
      + [0, 1, 2, 3, 4].map(i => `<rect x="${30 + i * 6}" y="${118 + i * i * 3.2}" width="${140 - i * 12}" height="${1.6 + i * 0.6}" fill="${i % 2 ? '#fff' : hi}" opacity=".6"/>`).join(''),
    rings: `<circle cx="100" cy="100" r="22" fill="url(#s)"/>`
      + [40, 62, 84].map((r, i) => `<circle cx="100" cy="100" r="${r}" fill="none" stroke="#fff" stroke-opacity="${(0.55 - i * 0.12).toFixed(2)}" stroke-width="${(2.2 - i * 0.4).toFixed(1)}"${i === 1 ? ' stroke-dasharray="3 7"' : ''}/>`).join('')
      + `<circle cx="159" cy="41" r="6" fill="#fff"/><circle cx="52" cy="122" r="4" fill="${hi}"/>`,
    prism: `<g transform="translate(100 100)">` + [0, 1, 2].map(i =>
      `<rect x="${-50 + i * 13}" y="${-50 + i * 13}" width="${100 - i * 26}" height="${100 - i * 26}" rx="7" transform="rotate(45)" fill="${i === 1 ? 'url(#s)' : '#fff'}" fill-opacity="${i === 1 ? 0.92 : 0.14}" stroke="#fff" stroke-opacity=".55" stroke-width="1.2"/>`).join('') + `</g>`,
    orbs: `<g filter="url(#b)"><circle cx="62" cy="70" r="46" fill="${hi}" opacity=".85"/><circle cx="140" cy="120" r="52" fill="${warm}" opacity=".8"/><circle cx="90" cy="150" r="34" fill="#fff" opacity=".35"/></g>`,
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs>`
    + `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${h(0, 90, 62)}"/><stop offset=".55" stop-color="${h(55, 85, 42)}"/><stop offset="1" stop-color="${dark}"/></linearGradient>`
    + `<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset="1" stop-color="${warm}"/></linearGradient>`
    + `<radialGradient id="r" cx=".25" cy=".2" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`
    + `<filter id="b"><feGaussianBlur stdDeviation="9"/></filter></defs>`
    + `<rect width="200" height="200" fill="url(#g)"/>${body[m]}<rect width="200" height="200" fill="url(#r)"/></svg>`
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  artCache.set(key, url); return url
}
