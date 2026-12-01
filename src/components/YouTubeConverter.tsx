// Direct YouTube URL → Official IFrame Full-Track Playback (Zero API key required!)
import { useState } from 'react'
import { Link2, Play } from 'lucide-react'
import { usePlayer } from '../audio/PlayerContext'
import type { Track } from '../types'

function extractYouTubeId(raw: string): string | null {
  const s = raw.trim()
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s
  try {
    const u = new URL(s)
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\//, '').split('/')[0]
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null
    }
    const v = u.searchParams.get('v')
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v
    const m = u.pathname.match(/\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/)
    return m ? m[1] : null
  } catch {
    return null
  }
}

export function YouTubeConverter() {
  const player = usePlayer()
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  const handlePlay = (e?: React.FormEvent) => {
    e?.preventDefault()
    const videoId = extractYouTubeId(url)
    if (!videoId) {
      setError('Paste a valid YouTube link (e.g. https://youtube.com/watch?v=... or youtu.be/...)')
      return
    }

    setError('')
    const track: Track = {
      id: `yt-${videoId}`,
      title: `YouTube Track (${videoId})`,
      artist: 'YouTube Official IFrame',
      duration: 0,
      hue: 353,
      version: 'original',
      src: '',
      youtubeId: videoId,
      artwork: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    }
    player.play(track, [track])
    setUrl('')
  }

  return (
    <div className="yt-card">
      <div className="yt-card__head">
        <div>
          <h3>Play any YouTube link in full</h3>
          <p>Paste any YouTube / YouTube Music URL to stream the full track through Sonic’s official IFrame player — no API key needed.</p>
        </div>
        <span className="yt-card__tag mono">IFRAME · FULL TRACK</span>
      </div>

      <form className="yt-card__form" onSubmit={handlePlay}>
        <label className="yt-card__input-wrap">
          <Link2 size={16} aria-hidden="true" />
          <input
            type="text"
            value={url}
            onChange={e => {
              setUrl(e.target.value)
              if (error) setError('')
            }}
            placeholder="https://music.youtube.com/watch?v=... or youtu.be/..."
            aria-label="YouTube URL"
          />
        </label>
        <button
          type="submit"
          disabled={!url.trim()}
          className="btn-solid"
          style={{ height: 44, opacity: !url.trim() ? 0.45 : 1 }}
        >
          <Play size={14} fill="currentColor" /> Play Full
        </button>
      </form>

      {error && (
        <div className="yt-card__alert" role="alert">
          {error}
        </div>
      )}

      <p className="yt-card__foot mono">
        For automatic full-track matching on Home &amp; Search, add a free YouTube Data API v3 key in Settings.
      </p>
    </div>
  )
}
