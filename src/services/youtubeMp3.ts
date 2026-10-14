// YouTube MP3 Converter Service
// RapidAPI: youtube-info-download-api

const API_KEY = import.meta.env.VITE_RAPIDAPI_KEY || ''
const API_HOST = 'youtube-info-download-api.p.rapidapi.com'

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

export interface ConversionStatus {
  status: 'idle' | 'converting' | 'ready' | 'error'
  progress: number
  mp3Url?: string
  title?: string
  error?: string
}

// Convert YouTube URL to MP3
export async function convertYouTubeToMP3(
  videoUrl: string,
  onProgress?: (status: ConversionStatus) => void
): Promise<string | null> {
  if (!API_KEY) {
    const error = 'Missing VITE_RAPIDAPI_KEY in .env'
    console.error('[YouTube MP3]', error)
    onProgress?.({ status: 'error', progress: 0, error })
    return null
  }

  try {
    onProgress?.({ status: 'converting', progress: 0 })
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
      throw new Error(`HTTP ${downloadRes.status}`)
    }

    const downloadData = (await downloadRes.json()) as DownloadResponse
    if (!downloadData.success) {
      throw new Error('Conversion failed')
    }

    console.log('[YouTube MP3] Download ID:', downloadData.id)
    const progressUrl = downloadData.progress_url
    const title = downloadData.info?.title || downloadData.title

    // Step 2: Poll progress
    let attempts = 0
    const maxAttempts = 90 // 90s timeout
    
    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 1000))

      const progressRes = await fetch(progressUrl)
      if (!progressRes.ok) {
        attempts++
        continue
      }

      const progressData = (await progressRes.json()) as ProgressResponse
      const progressPercent = Math.round((progressData.progress / 1000) * 100)
      
      console.log(`[YouTube MP3] Progress: ${progressPercent}%`)
      onProgress?.({ 
        status: 'converting', 
        progress: progressPercent,
        title 
      })

      if (progressData.success === 1 && progressData.download_url) {
        console.log('[YouTube MP3] Ready:', progressData.download_url)
        onProgress?.({ 
          status: 'ready', 
          progress: 100, 
          mp3Url: progressData.download_url,
          title 
        })
        return progressData.download_url
      }

      attempts++
    }

    throw new Error('Conversion timeout (90s)')
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error'
    console.error('[YouTube MP3] Error:', errorMsg)
    onProgress?.({ status: 'error', progress: 0, error: errorMsg })
    return null
  }
}

// Download MP3 file to user's device
export async function downloadMP3(mp3Url: string, filename: string): Promise<void> {
  try {
    console.log('[YouTube MP3] Downloading:', filename)
    
    const response = await fetch(mp3Url)
    if (!response.ok) throw new Error('Download failed')
    
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    
    const a = document.createElement('a')
    a.href = url
    a.download = filename.endsWith('.mp3') ? filename : `${filename}.mp3`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    
    console.log('[YouTube MP3] Downloaded:', filename)
  } catch (error) {
    console.error('[YouTube MP3] Download error:', error)
    throw error
  }
}

// Extract video ID from YouTube URL
export function extractYouTubeVideoId(url: string): string | null {
  try {
    // Support formats:
    // - https://www.youtube.com/watch?v=VIDEO_ID
    // - https://youtu.be/VIDEO_ID
    // - https://m.youtube.com/watch?v=VIDEO_ID
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
      /^([a-zA-Z0-9_-]{11})$/ // Just video ID
    ]
    
    for (const pattern of patterns) {
      const match = url.match(pattern)
      if (match) return match[1]
    }
    
    return null
  } catch {
    return null
  }
}

// Validate YouTube URL
export function isValidYouTubeUrl(url: string): boolean {
  return extractYouTubeVideoId(url) !== null
}
