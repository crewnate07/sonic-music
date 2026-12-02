import { useCallback, useEffect, useRef, useState } from 'react'
import { Maximize2, Pause, Play, Radio, RefreshCw } from 'lucide-react'
import { buildHomeFeed, type HomeFeed } from '../services/tasteEngine'
import { getCooldownArtists, getTimeSlotTopArtists } from '../services/tasteMemory'
import TrackRow from '../components/TrackRow'
import { usePlayer } from '../audio/PlayerContext'
import { useLibrary } from '../state/LibraryContext'
import { useAuth } from '../state/AuthContext'
import { YouTubeConverter } from '../components/YouTubeConverter'
import { artOf, fmt } from '../lib'

const greeting = () => {
  const h = new Date().getHours()
  return h < 5 ? ['Still', 'up?'] : h < 12 ? ['Good', 'morning.'] : h < 18 ? ['Good', 'afternoon.'] : ['Good', 'evening.']
}
const today = () =>
  new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short' }).toUpperCase()

let cachedFeed: HomeFeed | undefined
let cachedSignature = ''

export default function Home({ onOpenNowPlaying }: { onOpenNowPlaying: () => void }) {
  const p = usePlayer()
  const lib = useLibrary()
  const auth = useAuth()

  // Signature changes when the user's top recent/liked/YouTube Music artists shift so Home evolves with their taste
  const tasteSig = [
    ...lib.recent.slice(0, 4).map(t => t.artist),
    ...lib.liked.slice(0, 4).map(t => t.artist),
    ...auth.ytTopArtists.slice(0, 4),
  ].join('|')

  const [feed, setFeed] = useState<HomeFeed | undefined>(() =>
    cachedFeed && cachedSignature === tasteSig ? cachedFeed : cachedFeed,
  )
  const [refreshing, setRefreshing] = useState(false)
  const [err, setErr] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const loadFeed = useCallback(
    (force = false) => {
      if (!force && cachedFeed && cachedSignature === tasteSig) {
        setFeed(cachedFeed)
        return
      }
      abortRef.current?.abort()
      const ac = new AbortController()
      abortRef.current = ac
      setRefreshing(true)
      setErr(false)

      buildHomeFeed(
        lib.recent,
        [...lib.liked, ...auth.ytLiked],
        ac.signal,
        getTimeSlotTopArtists(4),
        getCooldownArtists(),
      )
        .then(res => {
          if (ac.signal.aborted) return
          cachedFeed = res
          cachedSignature = tasteSig
          setFeed(res)
        })
        .catch(() => {
          if (!ac.signal.aborted) setErr(true)
        })
        .finally(() => {
          if (!ac.signal.aborted) setRefreshing(false)
        })
    },
    [lib.recent, lib.liked, auth.ytLiked, tasteSig],
  )

  useEffect(() => {
    loadFeed(false)
    return () => abortRef.current?.abort()
  }, [loadFeed])

  const [g1, g2] = greeting()
  const hero = feed?.featured
  const picked = feed?.pickedForYou ?? []
  const recommended = feed?.recommended ?? []
  const jumpBack = lib.recent.slice(0, 8)
  const heroActive = hero && p.track?.id === hero.id
  const heroPlaying = heroActive && p.playing

  return (
    <div className="home">
      <header className="home-head">
        <div className="page-kicker mono">{today()}</div>
        <h1 className="page-title">{g1} <span className="serif">{g2}</span></h1>
      </header>

      {err && (
        <p role="alert" className="sec" style={{ color: 'var(--accent)' }}>
          Couldn’t load recommendations. Check your connection.
        </p>
      )}

      {/* Featured highlight — content layer: solid, crisp, no glass */}
      {!err && (
        <section className="feature" aria-label="Featured track">
          {hero ? (
            <>
              <img className="feature__glow" src={artOf(hero)} alt="" aria-hidden="true" />
              <div className="feature__art"><img src={artOf(hero)} alt={`${hero.title} artwork`} /></div>
              <div className="feature__info">
                <span className="feature__kicker mono">
                  {feed?.profile.hasHistory ? 'Tuned to your taste · 01' : 'Featured pick · 01'}
                </span>
                <h2 className="feature__title">{hero.title}</h2>
                <p className="feature__artist">{hero.artist}</p>
                <span className="feature__meta mono">
                  {fmt(hero.duration)}
                  {hero.genre ? ` · ${hero.genre}` : ''}
                  {p.hasYouTubeKey ? ' · YouTube Full Track' : ' · 30s Preview'}
                </span>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn-solid"
                    onClick={() => (heroActive ? p.toggle() : p.startRadio(hero))}
                  >
                    {heroPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                    {heroPlaying ? 'Pause' : 'Play now'}
                  </button>
                  <button type="button" className="btn-glass lg-pill lg-live" onClick={() => p.startRadio(hero)}>
                    <Radio size={15} /> Start Radio
                  </button>
                  {heroActive && (
                    <button type="button" className="btn-glass lg-pill lg-live" onClick={onOpenNowPlaying}>
                      <Maximize2 size={15} /> Now Playing
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="skel" style={{ aspectRatio: '1', borderRadius: 22 }} />
              <div className="feature__info">
                <div className="skel" style={{ height: 14, width: 160 }} />
                <div className="skel" style={{ height: 56, width: '80%' }} />
                <div className="skel" style={{ height: 18, width: 200 }} />
              </div>
            </>
          )}
        </section>
      )}

      {/* Jump back in — user's recent session plays for 1-tap resume */}
      {jumpBack.length > 0 && (
        <section className="sec" aria-labelledby="jump">
          <div className="sec-head">
            <h2 id="jump">Jump back in</h2>
            <span className="mono">{String(jumpBack.length).padStart(2, '0')} recent plays</span>
          </div>
          <div className="rail">
            {jumpBack.map(t => {
              const active = p.track?.id === t.id
              const playing = active && p.playing
              return (
                <button
                  key={`jb-${t.id}`}
                  type="button"
                  className="rail-card"
                  data-active={playing}
                  onClick={() => (active ? p.toggle() : p.startRadio(t))}
                  aria-label={`${playing ? 'Pause' : 'Play'} ${t.title} by ${t.artist}`}
                >
                  <span className="rail-card__art">
                    <img src={artOf(t)} alt="" draggable={false} loading="lazy" />
                    <span className="rail-card__play lg-circle lg-media lg-live" aria-hidden="true">
                      {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" style={{ marginLeft: 2 }} />}
                    </span>
                  </span>
                  <span className="rail-card__title">{t.title}</span>
                  <span className="rail-card__artist">{t.artist}</span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Picked for you — strictly 1 song per artist, curated from user's sonic neighborhood */}
      <section className="sec" aria-labelledby="pick">
        <div className="sec-head">
          <h2 id="pick">Picked for you</h2>
          <span className="mono">
            {feed
              ? feed.profile.topGenres.length > 0
                ? feed.profile.topGenres.slice(0, 2).join(' · ')
                : `${String(picked.length).padStart(2, '0')} artists`
              : 'Tuning'}
          </span>
        </div>
        <div className="rail">
          {picked.length > 0
            ? picked.map(t => {
                const active = p.track?.id === t.id
                const playing = active && p.playing
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="rail-card"
                    data-active={playing}
                    onClick={() => (active ? p.toggle() : p.startRadio(t))}
                    aria-label={`${playing ? 'Pause' : 'Start radio from'} ${t.title} by ${t.artist}`}
                  >
                    <span className="rail-card__art">
                      <img src={artOf(t)} alt="" draggable={false} loading="lazy" />
                      <span className="rail-card__play lg-circle lg-media lg-live" aria-hidden="true">
                        {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" style={{ marginLeft: 2 }} />}
                      </span>
                    </span>
                    <span className="rail-card__title">{t.title}</span>
                    <span className="rail-card__artist">{t.artist}</span>
                  </button>
                )
              })
            : Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="rail-card" aria-hidden="true">
                  <div className="skel" style={{ aspectRatio: '1' }} />
                </div>
              ))}
        </div>
      </section>

      {/* Recommended — multi-artist taste-matched liner-note index */}
      <section className="sec" aria-labelledby="rec">
        <div className="sec-head">
          <div>
            <h2 id="rec">Recommended</h2>
            {feed && (
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--ink-2)' }}>
                {feed.profile.label}
              </p>
            )}
          </div>
          <button
            type="button"
            className="btn-glass lg-pill lg-live"
            style={{ height: 34, padding: '0 13px', fontSize: '0.74rem' }}
            disabled={refreshing}
            onClick={() => loadFeed(true)}
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : undefined} />
            {refreshing ? 'Refreshing' : 'Refresh mix'}
          </button>
        </div>
        <div className="index">
          {recommended.length > 0
            ? recommended.map((t, i) => <TrackRow key={t.id} t={t} list={recommended} n={i + 1} radioOnPlay />)
            : Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="skel" style={{ height: 52, margin: '10px 0', borderRadius: 12 }} />
              ))}
        </div>
      </section>

      <section className="sec" aria-labelledby="yt">
        <div className="sec-head">
          <h2 id="yt">Direct YouTube player</h2>
          <span className="mono">Official IFrame</span>
        </div>
        <YouTubeConverter />
      </section>
    </div>
  )
}
