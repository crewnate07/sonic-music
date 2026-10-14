import type { MusicProvider, Track } from '../types'
import { MOCK } from '../data/mock'
import { toneUrl } from '../audio/tone'

const cache = new Map<string, string>()
const toTrack = (m: (typeof MOCK)[number]): Track => {
  if (!cache.has(m.id)) cache.set(m.id, toneUrl(m.tone, m.duration))
  const { tone: _t, ...rest } = m
  return { ...rest, src: cache.get(m.id)! }
}
const wait = (ms: number, s?: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms); s?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Aborted', 'AbortError')) })
})

export const mockProvider: MusicProvider = {
  async featured() { await wait(400); return MOCK.map(toTrack) },
  async search(q, signal) {
    await wait(500, signal)
    const s = q.trim().toLowerCase()
    return MOCK.filter(m => `${m.title} ${m.artist}`.toLowerCase().includes(s)).map(toTrack)
  },
  async suggest(q) {
    const s = q.trim().toLowerCase()
    return s ? [...new Set(MOCK.flatMap(m => [m.title.replace(/ \(.*\)/, ''), m.artist]))].filter(x => x.toLowerCase().includes(s)).slice(0, 5) : []
  },
}
// Tahap berikutnya: ganti dengan provider API sungguhan di sini.
export const provider: MusicProvider = mockProvider
