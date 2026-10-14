/**
 * Perilaku Welcome Page saat halaman dimuat / di-reload.
 *
 *  'session' (default) -> tampil sekali per tab/sesi browser. Reload di tab yang sama TIDAK menampilkannya lagi;
 *                         tab baru atau browser dibuka ulang menampilkannya lagi. (sessionStorage)
 *  'once'              -> tampil hanya pada kunjungan pertama di perangkat ini. (localStorage)
 *  'always'            -> tampil setiap kali halaman dimuat, termasuk reload.
 *  'never'             -> tidak pernah tampil (kecuali ?welcome di URL atau tombol di Settings).
 *
 * Berpindah halaman di dalam aplikasi tidak pernah memunculkan Welcome lagi, apa pun modenya.
 */
export type WelcomeMode = 'session' | 'once' | 'always' | 'never'
export const WELCOME_MODE: WelcomeMode = 'session'
export const WELCOME_KEY = 'sonic:welcome-seen'
