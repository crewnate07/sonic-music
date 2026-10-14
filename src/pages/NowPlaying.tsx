import { ChevronDown, MicOff } from 'lucide-react'
import { usePlayer } from '../audio/PlayerContext'
import { Controls, Seek } from '../components/PlayerBar'
import TrackRow, { Cover } from '../components/TrackRow'
import { coverArt } from '../lib'

export default function NowPlaying({ close }: { close: () => void }) {
  const p = usePlayer(); const t = p.track
  if (!t) return <div className="fixed inset-0 z-50 grid place-items-center bg-ink"><button onClick={close}>Belum ada lagu. Kembali</button></div>
  return (
    <div className="fixed inset-0 z-50 overflow-x-hidden overflow-y-auto bg-ink fade-in">
      <img src={t.artwork || coverArt(t.hue, t.title)} alt="" aria-hidden className="np-ambient pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover" />
      <div className="relative mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-8 p-5 lg:grid-cols-2 lg:p-10">
        <button onClick={close} aria-label="Tutup" className="ctl w-fit rounded-full bg-white/10 p-2 lg:col-span-2"><ChevronDown /></button>
        <section className="flex flex-col items-center gap-6">
          <Cover hue={t.hue} title={t.title} artwork={t.artwork} className={`aspect-square w-full max-w-sm !rounded-2xl transition-transform duration-700 ${p.playing ? 'scale-100' : 'scale-95'}`} />
          <div className="w-full max-w-sm">
            <h1 className="text-2xl font-bold">{t.title}</h1>
            <p className="text-white/60">{t.artist} · <span className="capitalize">{t.version}</span></p>
            {t.downloadAllowed && t.downloadUrl && (
              <a 
                href={t.downloadUrl} 
                download 
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium transition hover:bg-white/20"
              >
                Download MP3
              </a>
            )}
          </div>
          <div className="surface-card relative w-full max-w-sm space-y-3 rounded-3xl p-4"><Seek /><div className="flex justify-center"><Controls big /></div></div>
        </section>
        <section className="space-y-6">
          <div className="surface-card relative rounded-2xl p-6 text-center text-white/60">
            <MicOff className="mx-auto mb-2" /><p className="font-medium text-white/70">Lirik belum tersedia</p>
            <p className="text-sm">Integrasi lirik (synced & plain) dikerjakan di tahap berikutnya.</p>
          </div>
          <div><h2 className="mb-2 font-semibold">Antrean</h2>{p.queue.map((q, i) => <TrackRow key={q.id} t={q} list={p.queue} n={i + 1} />)}</div>
        </section>
      </div>
    </div>
  )
}
