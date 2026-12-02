import { createRoot } from 'react-dom/client'
import App from './App'
import { ThemeProvider } from './theme/ThemeContext'
import './index.css'
import './styles/tokens.css'
import './styles/app.css'
import './styles/motion.css'

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>,
)

if (import.meta.env.PROD) {
  const RELOAD_GUARD_KEY = 'sonic:reloaded-ver'
  let reloading = false

  const forceFreshReload = async (targetVer: string) => {
    if (reloading) return
    try {
      if (sessionStorage.getItem(RELOAD_GUARD_KEY) === targetVer) return
      sessionStorage.setItem(RELOAD_GUARD_KEY, targetVer)
    } catch {
      /* ignore */
    }
    reloading = true
    try {
      if ('caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.map(k => caches.delete(k)))
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations()
        await Promise.all(regs.map(r => r.update().catch(() => {})))
      }
    } catch {
      /* ignore */
    }
    window.location.reload()
  }

  const checkBuildVersion = async () => {
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
      if (!res.ok) return
      const data = (await res.json()) as { version?: string }
      if (data.version && data.version !== __APP_VERSION__) {
        void forceFreshReload(data.version)
      }
    } catch {
      /* ignore offline errors */
    }
  }

  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller)
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloading) {
        reloading = true
        window.location.reload()
      }
    })
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then(reg => reg.update().catch(() => {}))
        .catch(() => {})
    })
  }

  // Check immediately, whenever user returns to the tab on mobile, and every 60s
  window.addEventListener('load', () => { void checkBuildVersion() })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkBuildVersion()
  })
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void checkBuildVersion()
  }, 60_000)
}
