import crypto from 'node:crypto'

export interface SessionPayload {
  sub: string
  name: string
  email: string
  picture?: string
  accessToken: string
  refreshToken?: string
  expiresAt: number
}

export const SESSION_COOKIE = 'sonic_session'
export const OAUTH_TX_COOKIE = 'sonic_oauth_tx'

function getEncryptionKey(): Buffer {
  const secret = (process.env.SESSION_SECRET || process.env.GOOGLE_CLIENT_SECRET || '').trim()
  if (!secret || secret.length < 16) {
    throw new Error('Missing SESSION_SECRET or GOOGLE_CLIENT_SECRET')
  }
  return crypto.createHash('sha256').update(secret).digest()
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim())
}

/** AES-256-GCM authenticated encryption (confidential + tamper-proof). */
export function encryptJson(data: unknown): string {
  const key = getEncryptionKey()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const plaintext = Buffer.from(JSON.stringify(data), 'utf8')
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, encrypted]).toString('base64url')
}

export function decryptJson<T>(token: string | undefined): T | null {
  if (!token) return null
  try {
    const key = getEncryptionKey()
    const raw = Buffer.from(token, 'base64url')
    if (raw.length < 29) return null
    const iv = raw.subarray(0, 12)
    const tag = raw.subarray(12, 28)
    const ciphertext = raw.subarray(28)
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    return JSON.parse(decrypted.toString('utf8')) as T
  } catch {
    return null
  }
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function parseCookies(req: any): Record<string, string> {
  const header = String(req.headers?.cookie || '')
  const out: Record<string, string> = {}
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim()
    const v = part.slice(idx + 1).trim()
    if (k) out[k] = decodeURIComponent(v)
  }
  return out
}

export function isSecureRequest(req: any): boolean {
  const proto = String(req.headers?.['x-forwarded-proto'] || '')
  return proto === 'https' || process.env.VERCEL === '1'
}

export function serializeCookie(
  name: string,
  value: string,
  opts: { maxAge?: number; secure?: boolean; sameSite?: 'Lax' | 'Strict'; path?: string } = {},
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${opts.path || '/'}`, 'HttpOnly', `SameSite=${opts.sameSite || 'Lax'}`]
  if (opts.secure) parts.push('Secure')
  if (typeof opts.maxAge === 'number') parts.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`)
  return parts.join('; ')
}

export function appendSetCookie(res: any, cookieStr: string): void {
  const existing = res.getHeader?.('Set-Cookie')
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr])
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr])
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr])
  }
}

/** Validates Host header against allowlist to prevent Host-header injection & open redirects. */
export function getTrustedOrigin(req: any): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '')
  if (configured && /^https?:\/\//i.test(configured)) return configured

  const rawHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim()
  const isAllowed =
    rawHost === 'sonic-music-one.vercel.app' ||
    /^[a-z0-9-]+\.vercel\.app$/i.test(rawHost) ||
    /^localhost(:\d+)?$/i.test(rawHost) ||
    /^127\.0\.0\.1(:\d+)?$/.test(rawHost)

  if (!isAllowed) return 'https://sonic-music-one.vercel.app'
  const proto = isSecureRequest(req) ? 'https' : 'http'
  return `${proto}://${rawHost}`
}

/** CSRF defense for state-changing POST requests: verifies Origin/Referer matches trusted origin. */
export function verifySameOriginPost(req: any): boolean {
  const expected = getTrustedOrigin(req)
  const origin = String(req.headers?.origin || '').trim()
  if (origin) return origin === expected
  const referer = String(req.headers?.referer || '').trim()
  if (referer) return referer.startsWith(`${expected}/`) || referer === expected
  return false
}

export function readSession(req: any): SessionPayload | null {
  const cookies = parseCookies(req)
  return decryptJson<SessionPayload>(cookies[SESSION_COOKIE])
}

export function writeSessionCookie(req: any, res: any, session: SessionPayload): void {
  const token = encryptJson(session)
  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE, token, {
      maxAge: 60 * 60 * 24 * 30, // 30 days
      secure: isSecureRequest(req),
      sameSite: 'Lax',
    }),
  )
}

export function clearSessionCookies(req: any, res: any): void {
  const secure = isSecureRequest(req)
  appendSetCookie(res, serializeCookie(SESSION_COOKIE, '', { maxAge: 0, secure }))
  appendSetCookie(res, serializeCookie(OAUTH_TX_COOKIE, '', { maxAge: 0, secure }))
}

/** Refreshes Google access token server-side when within 2 minutes of expiry and rotates the HttpOnly cookie. */
export async function ensureFreshAccessToken(
  req: any,
  res: any,
  session: SessionPayload,
): Promise<SessionPayload | null> {
  if (session.expiresAt > Date.now() + 120_000) return session
  if (!session.refreshToken) return null

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) return null

  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: session.refreshToken,
        grant_type: 'refresh_token',
      }),
    })
    if (!r.ok) {
      clearSessionCookies(req, res)
      return null
    }
    const data = (await r.json()) as { access_token?: string; expires_in?: number }
    if (!data.access_token) return null
    const updated: SessionPayload = {
      ...session,
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in || 3500) * 1000,
    }
    writeSessionCookie(req, res, updated)
    return updated
  } catch {
    return null
  }
}
