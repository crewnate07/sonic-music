import { WELCOME_KEY, WELCOME_MODE } from '../config'

const store = () => (WELCOME_MODE === 'once' ? localStorage : sessionStorage)

/** Dipanggil sekali saat App pertama kali dibuat. `?welcome` di URL memaksa tampil (untuk testing). */
export function shouldShowWelcome(): boolean {
  try {
    if (new URLSearchParams(location.search).has('welcome')) return true
    if (WELCOME_MODE === 'always') return true
    if (WELCOME_MODE === 'never') return false
    return store().getItem(WELCOME_KEY) !== '1'
  } catch { return WELCOME_MODE !== 'never' }
}

export function markWelcomeSeen() {
  try {
    if (WELCOME_MODE === 'session' || WELCOME_MODE === 'once') store().setItem(WELCOME_KEY, '1')
    const u = new URL(location.href)
    if (u.searchParams.has('welcome')) { u.searchParams.delete('welcome'); history.replaceState(null, '', u) }
  } catch { /* abaikan */ }
}
