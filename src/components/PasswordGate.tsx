import { useState, useEffect } from 'react'

const CORRECT_PASSWORD = 'sonic2026' // Ganti password ini

export function PasswordGate({ children }: { children: React.ReactNode }) {
  const [password, setPassword] = useState('')
  const [authenticated, setAuthenticated] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // Check session
    const auth = sessionStorage.getItem('sonic_auth')
    if (auth === 'true') {
      setAuthenticated(true)
    }
  }, [])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (password === CORRECT_PASSWORD) {
      sessionStorage.setItem('sonic_auth', 'true')
      setAuthenticated(true)
    } else {
      setError('Password salah')
      setPassword('')
    }
  }

  if (authenticated) {
    return <>{children}</>
  }

  return (
    <div className="fixed inset-0 bg-gradient-to-br from-purple-900 via-black to-pink-900 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white/5 backdrop-blur-xl rounded-2xl border border-white/10 p-8">
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 mb-4">
            <span className="h-4 w-4 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 shadow-lg shadow-purple-500/50" />
            <h1 className="text-2xl font-bold">Sonic</h1>
          </div>
          <p className="text-white/60 text-sm">Music Downloader - Private Access</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="password" className="block text-sm font-medium mb-2">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full px-4 py-3 bg-black/30 border border-white/10 rounded-xl focus:outline-none focus:border-purple-500 transition-colors"
              autoFocus
            />
            {error && (
              <p className="mt-2 text-sm text-red-400">{error}</p>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-gradient-to-r from-purple-500 to-pink-500 rounded-xl font-medium hover:shadow-lg hover:shadow-purple-500/30 transition-all"
          >
            Unlock
          </button>
        </form>

        <p className="mt-6 text-xs text-white/40 text-center">
          Personal use only. Contact owner for access.
        </p>
      </div>
    </div>
  )
}
