import { cookies } from 'next/headers'
import { getPrisma } from '@/lib/prisma'
import { SESSION_COOKIE, isSessionExpired } from './session'
import type { User } from '@prisma/client'

/**
 * Resolve the currently authenticated user from the session cookie.
 * Returns null when there is no valid, non-expired session.
 * This is the single gate every protected API / page should call.
 */
export async function getCurrentUser(): Promise<User | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (!token) return null

  // We only store the SHA-256 id of the token server-side.
  const id = token.startsWith('gs_')
    ? (await import('node:crypto')).createHash('sha256').update(token).digest('hex')
    : token

  const session = await getPrisma().session.findUnique({ where: { id } })
  if (!session || isSessionExpired(session.expiresAt.getTime())) return null

  const user = await getPrisma().user.findUnique({ where: { id: session.userId } })
  return user
}

/** Throw-free variant returning the userId or a sentinel for logging. */
export async function requireUserId(): Promise<string | null> {
  const u = await getCurrentUser()
  return u?.id ?? null
}
