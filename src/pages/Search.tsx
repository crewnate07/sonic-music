import { useEffect, useMemo, useState } from 'react'
import { SearchX } from 'lucide-react'
import { provider } from '../services/itunesProvider'
import type { Track, Version } from '../types'
import TrackRow from '../components/TrackRow'

const versions: ('all' | Version)[] = ['all', 'original', 'remix', 'sped-up', 'slowed', 'live', 'instrumental']

export default function Search({ q }: { q: string }) {
  const [res, setRes] = useState<Track[]>(); const [err, setErr] = useState(false)
  const [f, setF] = useState<'all' | Version>('all'); const [sort, setSort] = useState('relevance')
  useEffect(() => {
    if (!q.trim()) { setRes(undefined); return }
    const ac = new AbortController(); setRes(undefined); setErr(false)
    provider.search(q, ac.signal).then(setRes).catch(e => e.name !== 'AbortError' && setErr(true))
    return () => ac.abort()
  }, [q])
  const list = useMemo(() => {
    const l = (res ?? []).filter(t => f === 'all' || t.version === f)
    return sort === 'title' ? [...l].sort((a, b) => a.title.localeCompare(b.title)) : sort === 'duration' ? [...l].sort((a, b) => a.duration - b.duration) : l
  }, [res, f, sort])

  if (!q.trim()) return <p className="py-20 text-center text-white/50">Cari judul lagu atau artis di kolom pencarian.</p>
  if (err) return <p role="alert" className="py-20 text-center text-red-400">Pencarian gagal. Coba lagi.</p>
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {versions.map(v => <button key={v} onClick={() => setF(v)} className={`rounded-full px-3 py-1 text-xs capitalize transition ${f === v ? 'bg-accent text-white' : 'chip text-white/70 hover:bg-white/10'}`}>{v}</button>)}
        <select aria-label="Urutkan" value={sort} onChange={e => setSort(e.target.value)} className="surface-input ml-auto rounded-lg bg-white/5 px-2 py-1 text-xs">
          <option value="relevance">Relevansi</option><option value="title">Judul</option><option value="duration">Durasi</option>
        </select>
      </div>
      {!res ? Array.from({ length: 5 }, (_, i) => <div key={i} className="mb-2 h-[60px] animate-pulse rounded-xl bg-white/5" />)
        : list.length ? list.map((t, i) => <TrackRow key={t.id} t={t} list={list} n={i + 1} />)
        : <div className="py-20 text-center text-white/50"><SearchX className="mx-auto mb-2" />Tidak ada hasil untuk “{q}”.</div>}
    </div>
  )
}
