import { useEffect, useState } from 'react'
import { provider } from '../services/itunesProvider'
import type { Track } from '../types'
import TrackRow, { Cover } from '../components/TrackRow'
import { usePlayer } from '../audio/PlayerContext'
import { YouTubeConverter } from '../components/YouTubeConverter'

const greeting = () => { const h = new Date().getHours(); return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam' }

export default function Home() {
  const [tracks, setTracks] = useState<Track[]>(); const [err, setErr] = useState(false); const p = usePlayer()
  useEffect(() => { provider.featured().then(setTracks).catch(() => setErr(true)) }, [])
  if (err) return <p className="text-red-400">Gagal memuat rekomendasi.</p>
  const hero = tracks?.[0]
  return (
    <div className="space-y-9">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{greeting()}</h1>

      {/* Hero: satu-satunya blok berwarna kuat di Home. Rona kacanya mengikuti lagu yang sedang diputar. */}
      <section className="hero hero-glass relative overflow-hidden rounded-3xl p-6 sm:p-10">
        {hero && <Cover hue={hero.hue} title={hero.title} artwork={hero.artwork} className="absolute -right-12 -top-10 h-44 w-44 rotate-12 !rounded-3xl opacity-60 sm:right-10 sm:opacity-90 sm:top-1/2 sm:h-64 sm:w-64 sm:-translate-y-1/2" />}
        <div className="relative max-w-[14rem] sm:max-w-md">
          <p className="text-sm font-medium text-white/80">iTunes Preview</p>
          <h2 className="mt-2 text-[1.75rem] font-bold leading-tight sm:text-5xl">Temukan suara berikutnya.</h2>
          {hero && <button onClick={() => p.play(hero, tracks)} className="mt-6 flex w-max items-center gap-3 whitespace-nowrap rounded-full bg-white py-2 pl-2 pr-5 text-sm font-semibold text-black shadow-lg transition hover:scale-105">
            <Cover hue={hero.hue} title={hero.title} artwork={hero.artwork} className="h-9 w-9 !rounded-full" />Putar “{hero.title}”</button>}
        </div>
      </section>

      <section aria-labelledby="pick">
        <h2 id="pick" className="mb-3 text-lg font-semibold">Pilihan untukmu</h2>
        <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
          {tracks ? tracks.map(t => (
            <button key={t.id} onClick={() => p.play(t, tracks)} className="group w-36 shrink-0 snap-start text-left sm:w-44">
              <Cover hue={t.hue} title={t.title} artwork={t.artwork} className="aspect-square w-full !rounded-2xl transition group-hover:-translate-y-0.5 group-hover:shadow-2xl" />
              <p className="mt-2 truncate text-sm font-medium">{t.title}</p>
              <p className="truncate text-xs text-white/55">{t.artist}</p>
            </button>
          )) : Array.from({ length: 4 }, (_, i) => <div key={i} className="aspect-square w-36 shrink-0 animate-pulse rounded-2xl bg-white/5 sm:w-44" />)}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Rekomendasi</h2>
        {tracks ? tracks.map((t, i) => <TrackRow key={t.id} t={t} list={tracks} n={i + 1} />)
          : Array.from({ length: 5 }, (_, i) => <div key={i} className="mb-2 h-[60px] animate-pulse rounded-xl bg-white/5" />)}
      </section>

      {/* YouTube MP3 Converter */}
      <section>
        <h2 className="mb-2 text-lg font-semibold">Full Track via YouTube</h2>
        <YouTubeConverter />
      </section>
    </div>
  )
}
