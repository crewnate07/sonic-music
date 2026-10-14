// YouTube Search + Batch Download Page
import { useState } from 'react'
import { Search, Download, Loader2, CheckCircle2, XCircle, Music2, Trash2, ExternalLink } from 'lucide-react'
import { 
  convertYouTubeToMP3, 
  downloadMP3,
  type ConversionStatus 
} from '../services/youtubeMp3'

interface YouTubeVideo {
  id: string
  title: string
  thumbnail: string
  duration: string
  channelTitle: string
  url: string
}

interface DownloadTask {
  video: YouTubeVideo
  status: ConversionStatus
}

export default function DownloadPage() {
  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState<YouTubeVideo[]>([])
  const [searching, setSearching] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [downloadQueue, setDownloadQueue] = useState<DownloadTask[]>([])
  const [error, setError] = useState('')

  const API_KEY = import.meta.env.VITE_RAPIDAPI_KEY || ''
  const YT_DOWNLOAD_HOST = 'youtube-info-download-api.p.rapidapi.com'
  const YT_SEARCH_HOST = 'youtube-search-and-download.p.rapidapi.com'

  // Search YouTube via RapidAPI (different endpoint for search)
  const handleSearch = async () => {
    if (!query.trim()) return
    if (!API_KEY) {
      setError('Missing VITE_RAPIDAPI_KEY - daftar di rapidapi.com')
      return
    }

    setSearching(true)
    setError('')
    setSearchResults([])

    try {
      // Use youtube-search-and-download API for search
      const res = await fetch(
        `https://${YT_SEARCH_HOST}/search?query=${encodeURIComponent(query)}&type=video`,
        {
          headers: {
            'x-rapidapi-key': API_KEY,
            'x-rapidapi-host': YT_SEARCH_HOST,
          },
        }
      )

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} - check API key atau subscribe ke youtube-search-and-download`)
      }

      const data = await res.json()
      console.log('[YouTube Search] Raw response:', data)
      
      // Parse response
      const items = data.contents || data.items || data.results || []
      
      const videos: YouTubeVideo[] = items.slice(0, 20).map((item: any) => {
        const video = item.video || item
        const videoId = video.videoId || video.id
        return {
          id: videoId,
          title: video.title?.text || video.title || 'Unknown',
          thumbnail: video.thumbnails?.[0]?.url || video.thumbnail || '',
          duration: video.lengthText || video.duration || '',
          channelTitle: video.author?.title || video.channelTitle || video.author || '',
          url: `https://youtube.com/watch?v=${videoId}`,
        }
      }).filter((v: YouTubeVideo) => v.id && v.title !== 'Unknown')

      console.log('[YouTube Search] Parsed videos:', videos.length)
      
      if (videos.length === 0) {
        setError('No results - coba query lebih spesifik')
      }
      
      setSearchResults(videos)
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Search failed'
      console.error('[YouTube Search] Error:', errMsg)
      setError(errMsg)
    } finally {
      setSearching(false)
    }
  }

  // Toggle selection
  const toggleSelect = (id: string) => {
    const newSet = new Set(selectedIds)
    if (newSet.has(id)) {
      newSet.delete(id)
    } else {
      newSet.add(id)
    }
    setSelectedIds(newSet)
  }

  // Select all
  const selectAll = () => {
    setSelectedIds(new Set(searchResults.map(v => v.id)))
  }

  // Clear selection
  const clearSelection = () => {
    setSelectedIds(new Set())
  }

  // Start batch download
  const startBatchDownload = async () => {
    const selected = searchResults.filter(v => selectedIds.has(v.id))
    if (selected.length === 0) return

    // Initialize queue
    const tasks: DownloadTask[] = selected.map(video => ({
      video,
      status: { status: 'idle', progress: 0 },
    }))
    setDownloadQueue(tasks)

    // Process sequentially (avoid rate limit)
    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i]
      
      // Update status callback
      const onProgress = (status: ConversionStatus) => {
        setDownloadQueue(prev => 
          prev.map((t, idx) => idx === i ? { ...t, status } : t)
        )
      }

      // Convert
      const mp3Url = await convertYouTubeToMP3(task.video.url, onProgress)

      if (mp3Url && task.status.title) {
        // Auto download
        try {
          await downloadMP3(mp3Url, task.status.title)
          onProgress({ status: 'ready', progress: 100, mp3Url, title: task.status.title })
        } catch (err) {
          onProgress({ status: 'error', progress: 0, error: 'Download failed' })
        }
      }

      // Small delay between conversions
      if (i < tasks.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000))
      }
    }
  }

  // Remove from queue
  const removeFromQueue = (index: number) => {
    setDownloadQueue(prev => prev.filter((_, i) => i !== index))
  }

  return (
    <div className="space-y-6 pb-32">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Music Downloader</h1>
        <p className="text-white/60 mt-1">Search YouTube → Convert MP3 → Download</p>
      </div>

      {/* Search Bar */}
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Search lagu di YouTube (e.g., Creep Radiohead original)"
            className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:border-white/30 transition-colors"
            disabled={searching}
          />
        </div>
        <button
          onClick={handleSearch}
          disabled={searching || !query.trim()}
          className="px-6 py-3 bg-gradient-to-r from-purple-500 to-pink-500 rounded-xl font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg hover:shadow-purple-500/30 transition-all flex items-center gap-2"
        >
          {searching ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Searching...
            </>
          ) : (
            <>
              <Search className="w-4 h-4" />
              Search
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400">
          {error}
        </div>
      )}

      {/* Search Results */}
      {searchResults.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-white/60">
              {searchResults.length} results · {selectedIds.size} selected
            </p>
            <div className="flex gap-2">
              <button
                onClick={selectAll}
                className="text-xs px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg transition-colors"
              >
                Select All
              </button>
              <button
                onClick={clearSelection}
                className="text-xs px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg transition-colors"
              >
                Clear
              </button>
              <button
                onClick={startBatchDownload}
                disabled={selectedIds.size === 0}
                className="text-xs px-4 py-1.5 bg-green-500/20 hover:bg-green-500/30 disabled:opacity-30 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download Selected ({selectedIds.size})
              </button>
            </div>
          </div>

          <div className="grid gap-3">
            {searchResults.map((video) => (
              <div
                key={video.id}
                className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                  selectedIds.has(video.id)
                    ? 'bg-purple-500/10 border-purple-500/30'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div 
                  className="relative group"
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleSelect(video.id)
                  }}
                >
                  {video.thumbnail ? (
                    <img
                      src={video.thumbnail}
                      alt={video.title}
                      className="w-24 h-16 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="w-24 h-16 rounded-lg bg-white/5 flex items-center justify-center">
                      <Music2 className="w-6 h-6 text-white/20" />
                    </div>
                  )}
                  {selectedIds.has(video.id) && (
                    <div className="absolute inset-0 bg-purple-500/20 rounded-lg flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6 text-purple-400" />
                    </div>
                  )}
                </div>

                <div 
                  className="flex-1 min-w-0"
                  onClick={() => toggleSelect(video.id)}
                >
                  <p className="font-medium truncate">{video.title}</p>
                  <p className="text-sm text-white/50 truncate">{video.channelTitle}</p>
                </div>

                <div className="flex items-center gap-2">
                  {video.duration && (
                    <div className="text-xs text-white/40 px-2 py-1 bg-black/20 rounded">
                      {video.duration}
                    </div>
                  )}
                  <a
                    href={video.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="p-2 hover:bg-white/10 rounded-lg transition-colors"
                    title="Preview di YouTube"
                  >
                    <ExternalLink className="w-4 h-4 text-white/60" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Download Queue */}
      {downloadQueue.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Download Queue</h2>
            <button
              onClick={() => setDownloadQueue([])}
              className="text-xs text-white/40 hover:text-white/60"
            >
              Clear All
            </button>
          </div>

          {downloadQueue.map((task, idx) => (
            <div
              key={idx}
              className="flex items-center gap-3 p-3 bg-black/20 rounded-xl border border-white/10"
            >
              <img
                src={task.video.thumbnail}
                alt={task.video.title}
                className="w-16 h-12 rounded object-cover"
              />

              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{task.video.title}</p>
                
                {task.status.status === 'converting' && (
                  <div className="mt-1">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-white/60">Converting...</span>
                      <span className="font-medium">{task.status.progress}%</span>
                    </div>
                    <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all"
                        style={{ width: `${task.status.progress}%` }}
                      />
                    </div>
                  </div>
                )}

                {task.status.status === 'ready' && (
                  <div className="flex items-center gap-1.5 mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />
                    <span className="text-xs text-green-400">Downloaded</span>
                  </div>
                )}

                {task.status.status === 'error' && (
                  <div className="flex items-center gap-1.5 mt-1">
                    <XCircle className="w-3.5 h-3.5 text-red-400" />
                    <span className="text-xs text-red-400">{task.status.error}</span>
                  </div>
                )}
              </div>

              <button
                onClick={() => removeFromQueue(idx)}
                className="p-1.5 hover:bg-white/10 rounded transition-colors"
              >
                <Trash2 className="w-4 h-4 text-white/40" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Info */}
      <div className="p-4 bg-gradient-to-br from-purple-500/10 to-pink-500/10 rounded-xl border border-white/10">
        <p className="text-sm text-white/80 mb-2">
          💡 <strong>Tips:</strong> Makin spesifik query (contoh: "Creep Radiohead original official"), makin akurat hasil. Conversions diproses sequential untuk avoid rate limit.
        </p>
        <p className="text-xs text-white/50 mb-2">
          ⚠️ Personal use only. Free tier: 125 conversions/day.
        </p>
        <p className="text-xs text-white/40">
          📦 <strong>Setup:</strong> Subscribe 2 API gratis di RapidAPI: <br/>
          1. <a href="https://rapidapi.com/h0p3rwe/api/youtube-search-and-download" target="_blank" rel="noopener" className="underline hover:text-white/60">youtube-search-and-download</a> (untuk search)<br/>
          2. <a href="https://rapidapi.com/valsuttlej53/api/youtube-info-download-api" target="_blank" rel="noopener" className="underline hover:text-white/60">youtube-info-download-api</a> (untuk convert MP3)
        </p>
      </div>
    </div>
  )
}
