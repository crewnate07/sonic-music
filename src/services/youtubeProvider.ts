// YouTube-to-MP3 provider via RapidAPI
// https://rapidapi.com/valsuttlej53/api/youtube-info-download-api
// Free tier: 500 units/day (~125 MP3 downloads/day)

import type { MusicProvider, Track } from '../types'

// Simple hash untuk hue color
function hashHue(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash % 360)
}

const API_KEY = import.meta.env.VITE_RAPIDAPI_KEY || ''
const API_HOST = 'youtube-info-download-api.p.rapidapi.com'
const SEARCH_API = 'https://www.googleapis.com/youtube/v3/search'
const YOUTUBE_API_KEY = import.meta.env.VITE_YOUTUBE_API_KEY || ''

interface YouTubeSearchResult {
  items: Array<{
    id: { videoId: string }
    snippet: {
      title: string
      description: string
      thumbnails: {
        medium: { url: string }
      }
    }
  }>
}

interface DownloadResponse {
  success: boolean
  id: string
  title: string
  progress_url: string
  info?: {
    title: string
    image: string
  }
}

interface ProgressResponse {
  success: 0 | 1
  progress: number
  text: string
  download_url?: string
}

// Cari di YouTube Music
async function searchYouTubeMusic(query: string): Promise<string[]> {
  try {
    // Fallback: construct YouTube search URL (user bisa klik dari search results)
    // Atau pakai unofficial YouTube search via RapidAPI jika ada
    const searchTerm = encodeURIComponent(`${query} music`)
    const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${searchTerm}`
    
    console.log('[YouTube] Search URL constructed (user manual or scrape needed):', youtubeSearchUrl)
    
    // Note: Official YouTube API requires API key untuk search
    // RapidAPI ada unofficial YouTube search juga
    return []
  } catch (error) {
    console.error('[YouTube] Search failed:', error)
    return []
  }
}

// Convert YouTube URL to MP3 via RapidAPI
async function convertToMP3(videoUrl: string): Promise<string | null> {
  if (!API_KEY) {
    console.error('[YouTube MP3] Missing VITE_RAPIDAPI_KEY')
    return null
  }

  try {
    console.log('[YouTube MP3] Starting conversion:', videoUrl)

    // Step 1: Start download
    const downloadRes = await fetch(
      `https://${API_HOST}/ajax/download.php?url=${encodeURIComponent(videoUrl)}&format=mp3&audio_quality=192`,
      {
        method: 'GET',
        headers: {
          'x-rapidapi-key': API_KEY,
          'x-rapidapi-host': API_HOST,
        },
      }
    )

    if (!downloadRes.ok) {
      console.error('[YouTube MP3] Download start failed:', downloadRes.status)
      return null
    }

    const downloadData = (await downloadRes.json()) as DownloadResponse
    if (!downloadData.success) {
      console.error('[YouTube MP3] Conversion failed')
      return null
    }

    console.log('[YouTube MP3] Download ID:', downloadData.id)
    const progressUrl = downloadData.progress_url

    // Step 2: Poll progress
    let attempts = 0
    const maxAttempts = 60 // 60s timeout
    
    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 1000)) // Wait 1s

      const progressRes = await fetch(progressUrl)
      if (!progressRes.ok) continue

      const progressData = (await progressRes.json()) as ProgressResponse
      console.log(`[YouTube MP3] Progress: ${progressData.progress}/1000`)

      if (progressData.success === 1 && progressData.download_url) {
        console.log('[YouTube MP3] Ready:', progressData.download_url)
        return progressData.download_url
      }

      attempts++
    }

    console.error('[YouTube MP3] Timeout waiting for conversion')
    return null
  } catch (error) {
    console.error('[YouTube MP3] Error:', error)
    return null
  }
}

const toTrack = (
  title: string,
  artist: string,
  duration: number,
  artwork: string,
  downloadUrl: string
): Track => ({
  id: `yt_${title}_${artist}`.replace(/\s+/g, '_'),
  title,
  artist,
  duration,
  hue: hashHue(title + artist),
  version: 'original',
  src: downloadUrl, // Direct MP3 URL
  artwork,
  downloadUrl, // MP3 downloadable (tapi respect user choice to save)
  downloadAllowed: false, // Manual download only (user responsibility)
})

export const youtubeProvider: MusicProvider = {
  async featured() {
    console.log('[YouTube MP3] Featured: not implemented (requires manual YouTube search)')
    return []
  },

  async search(q) {
    console.log('[YouTube MP3] Search:', q)
    if (!q.trim()) return []

    // This is a placeholder — real implementation needs:
    // 1. YouTube search API or RapidAPI YouTube search
    // 2. For each video: call convertToMP3
    // 3. Wait for all conversions (slow!)
    // Better: user pastes YouTube link directly or we implement via backend

    console.warn('[YouTube MP3] Frontend search limited — recommend backend implementation')
    return []
  },

  async suggest() {
    return []
  },
}

// Helper untuk manual YouTube URL conversion (untuk demo)
export async function convertYouTubeUrlToTrack(videoUrl: string, title: string, artist: string): Promise<Track | null> {
  const mp3Url = await convertToMP3(videoUrl)
  if (!mp3Url) return null

  return toTrack(title, artist, 0, '', mp3Url) // duration unknown
}

export const provider: MusicProvider = youtubeProvider
