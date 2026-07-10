import { randomBytes, createHash } from 'node:crypto'

export const SESSION_COOKIE = 'gs_session'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7 // 7 days

export interface Session {
  userId: string
  token: string
  expiresAt: number
}

/**
 * Create an opaque session token (random 32 bytes hex) plus its SHA-256 id
 * that we store in the DB. We keep only the hash server-side so a leaked
 * DB row cannot be used to impersonate a user.
 */
export function createSession(userId: string): Session {
  const raw = randomBytes(32).toString('hex')
  const token = `gs_${raw}`
  const id = createHash('sha256').update(token).digest('hex')
  return { userId, token: id, expiresAt: Date.now() + SESSION_TTL_MS }
}

export function isSessionExpired(expiresAt: number): boolean {
  return Date.now() > expiresAt
}
