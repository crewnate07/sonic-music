import crypto from 'node:crypto'
import {
  OAUTH_TX_COOKIE,
  appendSetCookie,
  clearSessionCookies,
  decryptJson,
  encryptJson,
  getTrustedOrigin,
  isGoogleAuthConfigured,
  isSecureRequest,
  parseCookies,
  readSession,
  serializeCookie,
  timingSafeEqualStr,
  verifySameOriginPost,
  writeSessionCookie,
} from './_authCrypto.js'

interface OAuthTransaction {
  state: string
  codeVerifier: string
  exp: number
}

const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ')

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  const action = String(req.query?.action || 'me').trim().toLowerCase()
  const origin = getTrustedOrigin(req)

  // 1. Session status (NEVER leaks OAuth tokens to frontend JS!)
  if (action === 'me') {
    const configured = isGoogleAuthConfigured()
    if (!configured) {
      return res.status(200).json({ authenticated: false, configured: false, user: null })
    }
    const session = readSession(req)
    if (!session) {
      return res.status(200).json({ authenticated: false, configured: true, user: null })
    }
    return res.status(200).json({
      authenticated: true,
      configured: true,
      user: {
        name: session.name,
        email: session.email,
        picture: session.picture || '',
      },
    })
  }

  // 2. Initiate Google OAuth 2.0 Authorization Code Flow + PKCE (S256) + CSRF state
  if (action === 'login') {
    if (!isGoogleAuthConfigured()) {
      return res.redirect(302, `${origin}/?auth=unconfigured`)
    }
    const state = crypto.randomBytes(32).toString('hex')
    const codeVerifier = crypto.randomBytes(32).toString('base64url')
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url')

    const tx: OAuthTransaction = { state, codeVerifier, exp: Date.now() + 10 * 60 * 1000 }
    appendSetCookie(
      res,
      serializeCookie(OAUTH_TX_COOKIE, encryptJson(tx), {
        maxAge: 600,
        secure: isSecureRequest(req),
        sameSite: 'Lax',
      }),
    )

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    authUrl.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID!.trim())
    authUrl.searchParams.set('redirect_uri', `${origin}/api/auth?action=callback`)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('scope', GOOGLE_SCOPES)
    authUrl.searchParams.set('access_type', 'offline')
    authUrl.searchParams.set('include_granted_scopes', 'true')
    authUrl.searchParams.set('prompt', 'consent')
    authUrl.searchParams.set('code_challenge', codeChallenge)
    authUrl.searchParams.set('code_challenge_method', 'S256')
    authUrl.searchParams.set('state', state)

    return res.redirect(302, authUrl.toString())
  }

  // 3. OAuth Callback — verify CSRF state (constant-time) + PKCE exchange + encrypted HttpOnly session cookie
  if (action === 'callback') {
    const secure = isSecureRequest(req)
    // Always consume & wipe the transaction cookie immediately
    appendSetCookie(res, serializeCookie(OAUTH_TX_COOKIE, '', { maxAge: 0, secure }))

    if (!isGoogleAuthConfigured()) {
      return res.redirect(302, `${origin}/?auth=unconfigured`)
    }

    const oauthErr = String(req.query?.error || '')
    const code = String(req.query?.code || '')
    const state = String(req.query?.state || '')
    if (oauthErr || !code || !state) {
      return res.redirect(302, `${origin}/?auth=denied`)
    }

    const cookies = parseCookies(req)
    const tx = decryptJson<OAuthTransaction>(cookies[OAUTH_TX_COOKIE])
    if (!tx || tx.exp < Date.now() || !timingSafeEqualStr(tx.state, state)) {
      return res.redirect(302, `${origin}/?auth=csrf_failed`)
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
          client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
          redirect_uri: `${origin}/api/auth?action=callback`,
          grant_type: 'authorization_code',
          code_verifier: tx.codeVerifier,
        }),
      })
      if (!tokenRes.ok) {
        return res.redirect(302, `${origin}/?auth=token_error`)
      }
      const tokens = (await tokenRes.json()) as {
        access_token?: string
        refresh_token?: string
        expires_in?: number
      }
      if (!tokens.access_token) {
        return res.redirect(302, `${origin}/?auth=token_error`)
      }

      const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      })
      if (!infoRes.ok) {
        return res.redirect(302, `${origin}/?auth=profile_error`)
      }
      const profile = (await infoRes.json()) as {
        sub?: string
        name?: string
        email?: string
        picture?: string
      }

      writeSessionCookie(req, res, {
        sub: profile.sub || '',
        name: profile.name || profile.email || 'YouTube Listener',
        email: profile.email || '',
        picture: profile.picture || undefined,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: Date.now() + (tokens.expires_in || 3500) * 1000,
      })

      return res.redirect(302, `${origin}/?auth=ok`)
    } catch {
      return res.redirect(302, `${origin}/?auth=error`)
    }
  }

  // 4. Logout — CSRF same-origin check + revoke token + clear HttpOnly cookies
  if (action === 'logout') {
    if (req.method !== 'POST' || !verifySameOriginPost(req)) {
      return res.status(403).json({ error: 'Forbidden' })
    }
    const session = readSession(req)
    clearSessionCookies(req, res)
    if (session?.accessToken) {
      fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(session.accessToken)}`, {
        method: 'POST',
      }).catch(() => {})
    }
    return res.status(200).json({ ok: true })
  }

  return res.status(400).json({ error: 'Invalid auth action' })
}
