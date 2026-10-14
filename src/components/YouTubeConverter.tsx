// YouTube MP3 Converter Component
// Manual YouTube URL → MP3 conversion untuk full track

import { useState } from 'react'

interface ConversionResult {
  title: string
  mp3Url: string
  thumbnail?: string
}

export function YouTubeConverter() {
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ConversionResult | null>(null)

  const API_KEY = import.meta.env.VITE_RAPIDAPI_KEY || ''
  const API_HOST = 'youtube-info-download-api.p.rapidapi.com'

  const handleConvert = async () => {
    if (!url.trim()) return
    if (!API_KEY) {
      setError('RapidAPI key missing. Add VITE_RAPIDAPI_KEY to .env')
      return
    }

    setLoading(true)
    setError('')
    setResult(null)

    try {
      // Step 1: Start conversion
      const downloadRes = await fetch(
        `https://${API_HOST}/ajax/download.php?url=${encodeURIComponent(url)}&format=mp3&audio_quality=192`,
        {
          method: 'GET',
          headers: {
            'x-rapidapi-key': API_KEY,
            'x-rapidapi-host': API_HOST,
          },
        }
      )

      if (!downloadRes.ok) {
        throw new Error(`API error: ${downloadRes.status}`)
      }

      const downloadData = await downloadRes.json()
      if (!downloadData.success) {
        throw new Error('Conversion failed')
      }

      const progressUrl = downloadData.progress_url
      const title = downloadData.info?.title || downloadData.title || 'Unknown Track'
      const thumbnail = downloadData.info?.image

      // Step 2: Poll progress
      let attempts = 0
      const maxAttempts = 60

      while (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 1500))

        const progressRes = await fetch(progressUrl)
        if (!progressRes.ok) {
          attempts++
          continue
        }

        const progressData = await progressRes.json()

        if (progressData.success === 1 && progressData.download_url) {
          setResult({
            title,
            mp3Url: progressData.download_url,
            thumbnail,
          })
          setLoading(false)
          return
        }

        attempts++
      }

      throw new Error('Conversion timeout (60s)')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      setLoading(false)
    }
  }

  const handleDownload = () => {
    if (!result) return
    const a = document.createElement('a')
    a.href = result.mp3Url
    a.download = `${result.title}.mp3`
    a.click()
  }

  return (
    <div className="space-y-4 p-6 bg-white/5 backdrop-blur-md rounded-2xl border border-white/10">
      <div>
        <h3 className="text-lg font-semibold mb-2">YouTube to MP3</h3>
        <p className="text-sm text-white/60">Paste YouTube URL untuk full track</p>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://youtube.com/watch?v=..."
          className="flex-1 px-4 py-2 bg-black/20 border border-white/10 rounded-lg focus:outline-none focus:border-white/30 transition-colors"
          disabled={loading}
        />
        <button
          onClick={handleConvert}
          disabled={loading || !url.trim()}
          className="px-6 py-2 bg-gradient-to-r from-pink-500 to-purple-600 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg hover:shadow-purple-500/50 transition-all"
        >
          {loading ? 'Converting...' : 'Convert'}
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-3 text-sm text-white/60">
          <div className="animate-spin h-4 w-4 border-2 border-white/20 border-t-white rounded-full" />
          <span>Converting to MP3... (bisa 10-60 detik)</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-3">
          <div className="flex items-start gap-3 p-3 bg-black/20 rounded-lg">
            {result.thumbnail && (
              <img
                src={result.thumbnail}
                alt={result.title}
                className="w-16 h-16 rounded object-cover"
              />
            )}
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{result.title}</p>
              <p className="text-sm text-white/60">Ready to play/download</p>
            </div>
          </div>

          <div className="flex gap-2">
            <audio
              controls
              src={result.mp3Url}
              className="flex-1 h-10"
              style={{ accentColor: '#a855f7' }}
            />
            <button
              onClick={handleDownload}
              className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors flex items-center gap-2"
              title="Download MP3"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download
            </button>
          </div>
        </div>
      )}

      <div className="text-xs text-white/40 space-y-1">
        <p>⚠️ Personal use only. Respect copyright.</p>
        <p>💡 Free tier: 125 conversions/day (RapidAPI)</p>
      </div>
    </div>
  )
}
