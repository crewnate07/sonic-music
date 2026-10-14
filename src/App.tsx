import { useCallback, useEffect, useRef, useState } from 'react'
import { Settings, Search as SearchIcon } from 'lucide-react'
import { PlayerProvider, usePlayer } from './audio/PlayerContext'
import { provider } from './services/mockProvider'
import Sidebar, { type View } from './components/Sidebar'
import PlayerBar from './components/PlayerBar'
import SettingsModal from './components/SettingsModal'
import { PasswordGate } from './components/PasswordGate'
import Welcome from './welcome/Welcome'
import { markWelcomeSeen, shouldShowWelcome } from './welcome/welcomeState'
import Home from './pages/Home'
import Search from './pages/Search'
import Download from './pages/Download'
import NowPlaying from './pages/NowPlaying'
import PageTransition from './components/PageTransition'
import { useLiquidPointer } from './hooks/useLiquidPointer'

function Soon({ name }: { name: string }) {
  return <p className="py-24 text-center text-white/50">{name} dikerjakan di tahap berikutnya.</p>
}

/** Warna sampul lagu yang sedang diputar menjadi rona cahaya latar, sehingga kaca di atasnya ikut berubah warna. */
function AmbientHue() {
  const hue = usePlayer().track?.hue
  useEffect(() => {
    const r = document.documentElement.style
    if (hue === undefined) r.removeProperty('--hue'); else r.setProperty('--hue', String(hue))
    return () => { r.removeProperty('--hue') }
  }, [hue])
  return null
}

export default function App() {
  useLiquidPointer() // kilau & rim light kaca mengikuti kursor (aktif hanya saat Liquid Glass ON)
  const [view, setView] = useState<View>('home')
  const [input, setInput] = useState(''); const [q, setQ] = useState(''); const [sug, setSug] = useState<string[]>([])
  // Status Welcome hidup di sini (di atas pergantian `view`), jadi berpindah halaman tidak pernah memunculkannya lagi.
  const [welcome, setWelcome] = useState(shouldShowWelcome)
  const [settings, setSettings] = useState(false)
  const shell = useRef<HTMLDivElement>(null); const main = useRef<HTMLElement>(null); const wasWelcome = useRef(welcome)

  useEffect(() => { const t = setTimeout(() => { setQ(input); if (input.trim()) setView(v => (v === 'now' ? v : 'search')) }, 350); return () => clearTimeout(t) }, [input])
  useEffect(() => { provider.suggest(input).then(setSug).catch(() => setSug([])) }, [input])

  // Selama Welcome tampil, aplikasi di belakangnya tidak bisa difokus/dibaca screen reader dan scroll dikunci.
  useEffect(() => {
    if (shell.current) shell.current.inert = welcome
    document.documentElement.style.overflow = welcome ? 'hidden' : ''
    if (wasWelcome.current && !welcome) main.current?.focus({ preventScroll: true })
    wasWelcome.current = welcome
    return () => { document.documentElement.style.overflow = '' }
  }, [welcome])

  const welcomeDone = useCallback(() => setWelcome(false), [])
  const closeSettings = useCallback(() => setSettings(false), [])

  return (
    <PasswordGate>
      <PlayerProvider>
        <AmbientHue />
        <div ref={shell} aria-hidden={welcome || undefined}>
          <Sidebar view={view} go={setView} onSettings={() => setSettings(true)} />
        <div className="pb-48 md:pb-32 md:pl-60">
          <header className="surface-bar bar-top sticky top-0 z-20 flex items-center gap-3 px-4 py-3 md:px-8">
            <label className="surface-input flex max-w-xl flex-1 items-center gap-2 rounded-full bg-white/[.07] px-4 py-2 transition focus-within:ring-2 focus-within:ring-accent">
              <SearchIcon size={18} className="text-white/60" />
              <input list="sug" value={input} onChange={e => setInput(e.target.value)} placeholder="Cari judul atau artis" aria-label="Cari" className="w-full bg-transparent text-sm outline-none placeholder:text-white/55" />
              <datalist id="sug">{sug.map(s => <option key={s} value={s} />)}</datalist>
            </label>
            <button aria-label="Pengaturan" aria-haspopup="dialog" onClick={() => setSettings(true)} className="ctl ml-auto flex items-center gap-2 rounded-full p-2 text-white/75 hover:bg-white/10 sm:px-4"><Settings size={20} /><span className="hidden text-sm font-medium sm:inline">Pengaturan</span></button>
          </header>
          <main ref={main} tabIndex={-1} className="px-4 py-4 outline-none md:px-8">
            <PageTransition view={view}>
              {v => <>
                {v === 'home' && <Home />}
                {v === 'search' && <Search q={q} />}
                {v === 'downloads' && <Download />}
                {(v === 'library' || v === 'playlists') && <Soon name={v} />}
              </>}
            </PageTransition>
          </main>
        </div>
        <PlayerBar onOpen={() => setView('now')} />
        {view === 'now' && <NowPlaying close={() => setView('home')} />}
      </div>
      {settings && <SettingsModal onClose={closeSettings} onReplayWelcome={() => { setSettings(false); setWelcome(true) }} />}
      {welcome && <Welcome onEnter={markWelcomeSeen} onDone={welcomeDone} />}
    </PlayerProvider>
    </PasswordGate>
  )
}
