'use client'

const SESSION_COOKIE = 'gs_session'

/** Read the session cookie on the client (for WS auth handshake). */
export function getSessionToken(): string | null {
  if (typeof document === 'undefined') return null
  const m = document.cookie.match(/(?:^|; )gs_session=([^;]+)/)
  return m ? decodeURIComponent(m[1]) : null
}
