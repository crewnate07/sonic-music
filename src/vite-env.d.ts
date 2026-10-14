/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_JAMENDO_CLIENT_ID: string
  readonly VITE_MUSIC_API_BASE_URL?: string
  readonly VITE_LYRICS_API_BASE_URL?: string
  readonly VITE_RAPIDAPI_KEY: string
  readonly VITE_YOUTUBE_API_KEY: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
