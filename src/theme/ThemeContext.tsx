import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

/** Harus sama dengan kunci di skrip inline index.html. Nilai tersimpan: 'on' | 'off'. Default: on. */
export const GLASS_KEY = 'sonic:glass'

const read = () => { try { return localStorage.getItem(GLASS_KEY) !== 'off' } catch { return true } }

interface ThemeCtx { glass: boolean; setGlass(v: boolean): void; toggleGlass(): void }
const Ctx = createContext<ThemeCtx>(null as never)
export const useTheme = () => useContext(Ctx)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [glass, set] = useState(read)

  // Seluruh skin diatur CSS lewat atribut ini: html[data-glass="on|off"]
  useEffect(() => { document.documentElement.dataset.glass = glass ? 'on' : 'off' }, [glass])

  const setGlass = useCallback((v: boolean) => {
    set(v)
    try { localStorage.setItem(GLASS_KEY, v ? 'on' : 'off') } catch { /* mode privat: tetap berfungsi tanpa persist */ }
  }, [])

  // Sinkron antar tab
  useEffect(() => {
    const f = (e: StorageEvent) => { if (e.key === GLASS_KEY) set(e.newValue !== 'off') }
    window.addEventListener('storage', f)
    return () => window.removeEventListener('storage', f)
  }, [])

  const value = useMemo(() => ({ glass, setGlass, toggleGlass: () => setGlass(!glass) }), [glass, setGlass])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
