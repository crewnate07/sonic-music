// Membuat WAV demo di browser agar player bisa diuji tanpa sumber audio nyata.
export function toneUrl(base: number, sec = 24): string {
  const sr = 8000, n = sr * sec, b = new ArrayBuffer(44 + n), v = new DataView(b)
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true)
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr, true)
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true)
  const notes = [1, 1.25, 1.5, 1.25]
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = base * notes[Math.floor(t * 2) % 4], env = 1 - ((t * 2) % 1) * 0.6
    v.setUint8(44 + i, 128 + Math.sin(2 * Math.PI * f * t) * 60 * env)
  }
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))
}
