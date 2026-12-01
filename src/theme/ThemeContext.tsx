import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

/** Harus sama dengan kunci di skrip inline index.html. */
export const GLASS_KEY = 'sonic:glass'
export const SURFACE_KEY = 'sonic:surface'

export type SurfaceMode = 'light' | 'dark'
export type SurfacePref = 'light' | 'dark' | 'auto'

const readGlass = () => {
  try { return localStorage.getItem(GLASS_KEY) !== 'off' } catch { return true }
}

const readSurfacePref = (): SurfacePref => {
  try {
    const v = localStorage.getItem(SURFACE_KEY)
    return v === 'dark' || v === 'auto' ? v : 'light'
  } catch {
    return 'light'
  }
}

const getSystemSurface = (): SurfaceMode =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'

interface ThemeCtx {
  glass: boolean
  setGlass(v: boolean): void
  toggleGlass(): void
  surface: SurfaceMode
  surfacePref: SurfacePref
  setSurface(v: SurfaceMode): void
  setSurfacePref(v: SurfacePref): void
  toggleSurface(): void
}
const Ctx = createContext<ThemeCtx>(null as never)
export const useTheme = () => useContext(Ctx)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [glass, setGlassState] = useState(readGlass)
  const [surfacePref, setSurfacePrefState] = useState<SurfacePref>(readSurfacePref)
  const [systemSurface, setSystemSurface] = useState<SurfaceMode>(getSystemSurface)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemSurface(mq.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const surface: SurfaceMode = surfacePref === 'auto' ? systemSurface : surfacePref

  useEffect(() => { document.documentElement.dataset.glass = glass ? 'on' : 'off' }, [glass])
  useEffect(() => { document.documentElement.dataset.surface = surface }, [surface])

  const setGlass = useCallback((v: boolean) => {
    setGlassState(v)
    try { localStorage.setItem(GLASS_KEY, v ? 'on' : 'off') } catch { /* private mode */ }
  }, [])

  const setSurfacePref = useCallback((v: SurfacePref) => {
    setSurfacePrefState(v)
    try { localStorage.setItem(SURFACE_KEY, v) } catch { /* private mode */ }
  }, [])

  const setSurface = useCallback((v: SurfaceMode) => setSurfacePref(v), [setSurfacePref])

  useEffect(() => {
    const f = (e: StorageEvent) => {
      if (e.key === GLASS_KEY) setGlassState(e.newValue !== 'off')
      if (e.key === SURFACE_KEY) {
        setSurfacePrefState(e.newValue === 'dark' || e.newValue === 'auto' ? e.newValue : 'light')
      }
    }
    window.addEventListener('storage', f)
    return () => window.removeEventListener('storage', f)
  }, [])

  const value = useMemo(
    () => ({
      glass,
      setGlass,
      toggleGlass: () => setGlass(!glass),
      surface,
      surfacePref,
      setSurface,
      setSurfacePref,
      toggleSurface: () => setSurfacePref(surface === 'light' ? 'dark' : 'light'),
    }),
    [glass, setGlass, surface, surfacePref, setSurface, setSurfacePref],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
